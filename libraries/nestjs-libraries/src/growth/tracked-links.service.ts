import {
  BadRequestException,
  ConflictException,
  GoneException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import { PrismaService } from '../database/prisma/prisma.service';

/**
 * Encurtador rastreável PRÓPRIO da Organicat (growth).
 *
 * Diferente dos provedores BYOK de short-link (Bitly etc., que continuam
 * como opção avançada em `short-linking/`), aqui o link curto é nosso:
 * `GET /l/:slug` -> 302 para o destino com UTMs aplicadas, registrando o
 * clique (sem IP em claro: só hash com sal).
 *
 * Modelos Prisma (adicionados pelo integrador, ver schema.prisma):
 *   TrackedLink      { id, organizationId, brandId?, slug @unique, targetUrl,
 *                      title?, postId?, integrationId?, channel?, productId?,
 *                      templateId?, variantKey?, utmSource?, utmMedium?,
 *                      utmCampaign?, utmContent?, enabled, clickCount,
 *                      lastClickedAt?, expiresAt?, createdById?, data Json,
 *                      createdAt, updatedAt }
 *   TrackedLinkClick { id, organizationId, trackedLinkId, clickedAt,
 *                      referrer?, userAgent?, ipHash?, country?, device?,
 *                      browser?, isBot, data Json }
 *
 * Como os tipos gerados podem não existir ainda neste checkout, o acesso é
 * via cast `any` confinado ao getter `db` — quando o client for regenerado,
 * trocar o cast por tipos é um diff mecânico.
 */

export interface TrackedLinkRow {
  id: string;
  organizationId: string;
  brandId: string | null;
  slug: string;
  targetUrl: string;
  title: string | null;
  postId: string | null;
  integrationId: string | null;
  channel: string | null;
  productId: string | null;
  templateId: string | null;
  variantKey: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmContent: string | null;
  enabled: boolean;
  clickCount: number;
  lastClickedAt: Date | string | null;
  expiresAt: Date | string | null;
  createdById: string | null;
  data: Record<string, unknown> | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface TrackedLinkDto extends TrackedLinkRow {
  /** URL curta pública (`<base>/l/<slug>`). */
  shortUrl: string;
  /** Destino final já com UTMs aplicadas (o que o 302 entrega). */
  resolvedUrl: string;
  expired: boolean;
}

export interface CreateTrackedLinkInput {
  targetUrl: string;
  slug?: string;
  title?: string;
  brandId?: string;
  postId?: string;
  integrationId?: string;
  channel?: string;
  productId?: string;
  templateId?: string;
  variantKey?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  enabled?: boolean;
  expiresAt?: string | null;
  data?: Record<string, unknown>;
}

export type UpdateTrackedLinkInput = Partial<
  Omit<CreateTrackedLinkInput, 'data'>
> & { data?: Record<string, unknown> };

export interface CreateForPostInput {
  postId: string;
  integrationId?: string;
  /** Identificador do canal (ex.: 'instagram', 'facebook', 'threads'). */
  channel: string;
  targetUrl: string;
  title?: string;
  brandId?: string;
  productId?: string;
  templateId?: string;
  variantKey?: string;
  utmCampaign?: string;
  createdById?: string;
}

export interface ClickContext {
  ip?: string;
  userAgent?: string;
  referrer?: string;
  /** Código de país vindo de header de borda (cf-ipcountry etc.). */
  country?: string;
  /** `Purpose: prefetch` / `Sec-Purpose: prefetch` etc. */
  prefetch?: boolean;
}

export type RedirectResult =
  | { status: 'ok'; location: string; isBot: boolean; link: TrackedLinkRow }
  | { status: 'not_found' | 'disabled' | 'expired' | 'rate_limited' };

// ---------------------------------------------------------------------------
// Slug
// ---------------------------------------------------------------------------

/** Palavras que nunca podem ser slug (rotas do app/API + termos sensíveis). */
export const RESERVED_SLUGS = new Set([
  'l', 'r', 'go', 'api', 'auth', 'login', 'logout', 'register', 'signup',
  'admin', 'app', 'links', 'link', 'public', 'static', 'assets', 'health',
  'stripe', 'webhook', 'webhooks', 'oauth', 'settings', 'billing',
  'dashboard', 'posts', 'post', 'media', 'files', 'file', 'brands', 'brand',
  'campaigns', 'campaign', 'analytics', 'commerce', 'enterprise',
  'providers', 'provider', 'setup', 'users', 'user', 'organizations',
  'organization', 'integrations', 'integration', 'notifications',
  'calendar', 'profile', 'support', 'help', 'terms', 'privacy', 'about',
  'pricing', 'organicat', 'postmill', 'undefined', 'null', 'new', 'edit',
  'delete', 'create', 'qr', 'stats', 'redirect', 'click', 'track',
  'tracking', 'short', 'url', 'me', 'root', 'system', 'internal', 'config',
  'robots', 'sitemap', 'favicon', 'inngest', 'copilot', 'agents', 'mcp',
  'well-known', 'password', 'reset', 'verify', 'confirm', 'unsubscribe',
  'opt-in', 'opt-out', 'portal', 'checkout', 'pay', 'payment', 'account',
]);

const SLUG_RE = /^[a-z0-9](?:[a-z0-9_-]{1,62}[a-z0-9])?$/;

/** Normaliza e valida um slug personalizado. Lança 400 pt-BR se inválido. */
export function normalizeSlug(raw: string): string {
  const slug = String(raw || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, '-');
  if (slug.length < 3 || slug.length > 64 || !SLUG_RE.test(slug)) {
    throw new BadRequestException(
      'Slug inválido: use de 3 a 64 caracteres (letras minúsculas, números, hífen ou underline), começando e terminando com letra ou número.'
    );
  }
  if (RESERVED_SLUGS.has(slug)) {
    throw new BadRequestException(
      `O slug "${slug}" é reservado pela plataforma. Escolha outro.`
    );
  }
  return slug;
}

export function isReservedSlug(slug: string): boolean {
  return RESERVED_SLUGS.has(String(slug || '').toLowerCase());
}

// Alfabeto sem caracteres ambíguos (0/O, 1/l/I) para leitura em voz alta/QR.
const SLUG_ALPHABET = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** Slug aleatório com CSPRNG (rejection sampling, sem viés de módulo). */
export function generateSlug(length = 7): string {
  const out: string[] = [];
  while (out.length < length) {
    for (const byte of randomBytes(length * 2)) {
      if (byte >= 256 - (256 % SLUG_ALPHABET.length)) continue;
      out.push(SLUG_ALPHABET[byte % SLUG_ALPHABET.length]);
      if (out.length === length) break;
    }
  }
  return out.join('');
}

// ---------------------------------------------------------------------------
// URL de destino segura
// ---------------------------------------------------------------------------

function isPrivateIpv4(host: string): boolean {
  const parts = host.split('.');
  if (parts.length !== 4 || parts.some((p) => !/^\d{1,3}$/.test(p))) {
    return false;
  }
  const [a, b] = parts.map(Number);
  return (
    a === 0 || // 0.0.0.0/8 "this host"
    a === 10 || // privado
    a === 127 || // loopback
    (a === 169 && b === 254) || // link-local + metadata 169.254.169.254
    (a === 172 && b >= 16 && b <= 31) || // privado
    (a === 192 && b === 168) || // privado
    (a === 192 && b === 0) || // 192.0.0.0/24 + TEST-NET-1 192.0.2.0/24
    (a === 198 && (b === 18 || b === 19)) || // benchmarking 198.18.0.0/15
    (a === 198 && b === 51) || // TEST-NET-2
    (a === 203 && b === 0) || // TEST-NET-3
    a >= 224 // multicast + reservado + broadcast
  );
}

function isPrivateIpv6(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === '::1' || h === '::') return true;
  if (/^fe[89ab]/.test(h)) return true; // fe80::/10 link-local
  if (/^f[cd]/.test(h)) return true; // fc00::/7 unique local
  if (h.startsWith('ff')) return true; // multicast
  const mapped = h.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateIpv4(mapped[1]);
  if (h.startsWith('64:ff9b:')) return true; // NAT64 (pode embutir IPv4 privado)
  if (h.startsWith('2001:db8')) return true; // documentação
  return false;
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'metadata',
  'metadata.google.internal',
  'metadata.google',
  'instance-data',
  'instance-data-compute',
]);

/**
 * Valida a URL de destino. Só http/https públicos: sem credenciais embutidas,
 * sem localhost/rede privada/metadata de nuvem e sem loop para o próprio
 * encurtador. Não resolvemos DNS aqui de propósito: o servidor nunca busca a
 * URL (só devolve 302 ao navegador), então não há superfície SSRF; o bloqueio
 * de IP literal é defesa contra link curto apontando para rede interna de
 * quem clica.
 */
export function validateTargetUrl(raw: string, shortBase?: string): URL {
  const value = String(raw || '').trim();
  if (!value || value.length > 2048) {
    throw new BadRequestException('Informe uma URL de destino válida (até 2048 caracteres).');
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new BadRequestException('URL de destino inválida. Use o endereço completo, começando com https://');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new BadRequestException('A URL de destino precisa começar com http:// ou https://');
  }
  if (url.username || url.password) {
    throw new BadRequestException('A URL de destino não pode conter usuário/senha embutidos.');
  }
  const host = url.hostname.toLowerCase();
  if (
    !host ||
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    isPrivateIpv4(host) ||
    (host.includes(':') && isPrivateIpv6(host))
  ) {
    throw new BadRequestException(
      'A URL de destino aponta para um endereço interno/local e não pode ser encurtada.'
    );
  }
  if (shortBase) {
    try {
      const base = new URL(shortBase);
      if (url.host === base.host && /^\/l\//.test(url.pathname)) {
        throw new BadRequestException(
          'A URL de destino já é um link curto da Organicat (isso criaria um loop de redirecionamento).'
        );
      }
    } catch (e) {
      if (e instanceof BadRequestException) throw e;
      // base mal configurada não invalida o destino do usuário
    }
  }
  return url;
}

// ---------------------------------------------------------------------------
// UTM
// ---------------------------------------------------------------------------

export interface UtmFields {
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  utmContent?: string | null;
}

export function sanitizeUtm(value?: string | null): string | null {
  const clean = String(value || '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 120);
  return clean || null;
}

/**
 * Aplica UTMs ao destino sem sobrescrever parâmetros que já existem na URL
 * (quem montou a URL final manda). Aplicado no redirect, então editar a UTM
 * do link muda o destino sem trocar o slug já publicado.
 */
export function appendUtm(targetUrl: string, utm: UtmFields): string {
  let url: URL;
  try {
    url = new URL(targetUrl);
  } catch {
    return targetUrl;
  }
  const pairs: [string, string | null][] = [
    ['utm_source', sanitizeUtm(utm.utmSource)],
    ['utm_medium', sanitizeUtm(utm.utmMedium)],
    ['utm_campaign', sanitizeUtm(utm.utmCampaign)],
    ['utm_content', sanitizeUtm(utm.utmContent)],
  ];
  for (const [key, value] of pairs) {
    if (value && !url.searchParams.has(key)) url.searchParams.set(key, value);
  }
  return url.toString();
}

// ---------------------------------------------------------------------------
// Clique: bot / device / browser / IP
// ---------------------------------------------------------------------------

const BOT_RE =
  /(bot|crawler|spider|slurp|bingpreview|facebookexternalhit|facebot|twitterbot|linkedinbot|whatsapp|telegrambot|discordbot|slackbot|pinterest|embedly|quora link preview|showyoubot|outbrain|vkshare|w3c_validator|headlesschrome|lighthouse|pagespeed|gtmetrix|pingdom|uptimerobot|statuscake|python-requests|curl\/|wget\/|go-http-client|java\/|libwww|scrapy|ahrefs|semrush|mj12bot|dotbot|petalbot|bytespider|gptbot|claudebot|ccbot|perplexitybot|amazonbot|applebot|duckduckbot|yandex|baiduspider|sogou|exabot|ia_archiver|archive\.org_bot)/i;

export function isBotUserAgent(userAgent?: string | null): boolean {
  const ua = String(userAgent || '').trim();
  if (!ua) return true; // sem UA não é navegador de pessoa
  return BOT_RE.test(ua);
}

export function parseDevice(userAgent?: string | null): string {
  const ua = String(userAgent || '');
  if (!ua) return 'desconhecido';
  if (/(ipad|tablet|kindle|silk|playbook)/i.test(ua)) return 'tablet';
  if (/(mobi|iphone|ipod|android.*mobile|windows phone|blackberry)/i.test(ua)) {
    return 'celular';
  }
  if (/android/i.test(ua)) return 'tablet';
  return 'computador';
}

export function parseBrowser(userAgent?: string | null): string {
  const ua = String(userAgent || '');
  if (/edg(a|ios)?\//i.test(ua)) return 'Edge';
  if (/opr\/|opera/i.test(ua)) return 'Opera';
  if (/samsungbrowser/i.test(ua)) return 'Samsung Internet';
  if (/firefox\/|fxios\//i.test(ua)) return 'Firefox';
  if (/crios\/|chrome\//i.test(ua)) return 'Chrome';
  if (/safari\//i.test(ua)) return 'Safari';
  if (!ua) return 'desconhecido';
  return 'outro';
}

/** Hash do IP com sal do servidor — nunca guardamos o IP em claro (LGPD). */
export function hashIp(ip?: string | null): string | null {
  const value = String(ip || '').trim();
  if (!value) return null;
  const salt =
    process.env.TRACKED_LINK_IP_SALT ||
    process.env.JWT_SECRET ||
    'organicat-tracked-links';
  return createHash('sha256').update(`${salt}:${value}`).digest('hex').slice(0, 32);
}

export function sanitizeCountry(raw?: string | null): string | null {
  const code = String(raw || '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code) || code === 'XX' || code === 'T1') return null;
  return code;
}

// ---------------------------------------------------------------------------
// Injeção automática ao publicar (toggle org + override por post)
// ---------------------------------------------------------------------------

/** Canais cuja legenda não tem link clicável: link vai no 1º comentário. */
export const FIRST_COMMENT_LINK_CHANNELS = new Set([
  'instagram',
  'instagram-standalone',
]);

export type TrackedLinkPlacement = 'caption' | 'first-comment';

/** Onde o link rastreável entra neste canal. */
export function trackedLinkPlacement(channel?: string | null): TrackedLinkPlacement {
  return FIRST_COMMENT_LINK_CHANNELS.has(String(channel || '').toLowerCase())
    ? 'first-comment'
    : 'caption';
}

/**
 * Efetivo = override do post (settings.trackedLinkAuto) se booleano, senão o
 * padrão da organização (default LIGADO quando a coluna ainda não existe /
 * org não encontrada — decisão do João: automático com toggle).
 */
export function resolveTrackedLinkAuto(
  orgDefault: boolean | null | undefined,
  postOverride?: unknown
): boolean {
  if (typeof postOverride === 'boolean') return postOverride;
  return orgDefault !== false;
}

export interface ExtractedUrl {
  raw: string;
  core: string;
  trailing: string;
}

/** URLs únicas de um texto, com pontuação final separada. */
export function extractUrls(text: string): ExtractedUrl[] {
  const seen = new Set<string>();
  const out: ExtractedUrl[] = [];
  for (const raw of String(text || '').match(/https?:\/\/[^\s<>"']+/g) || []) {
    if (seen.has(raw)) continue;
    seen.add(raw);
    const trailing = raw.match(/[).,;:!?]+$/)?.[0] || '';
    out.push({ raw, core: trailing ? raw.slice(0, -trailing.length) : raw, trailing });
  }
  return out;
}

/** Remove URLs cruas da legenda (Instagram) e limpa espaços duplicados. */
export function stripUrlsFromCaption(text: string, raws: string[]): string {
  let out = String(text || '');
  for (const raw of raws) out = out.split(raw).join('');
  return out
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]+\n/g, '\n')
    .trim();
}

/**
 * Plano do 1º comentário: mescla comentário do usuário + link rastreável
 * (Instagram) sem duplicar em retry — se um dos dois já foi postado
 * (marcador), posta só o que falta; link já presente no texto não repete.
 */
export function planFirstComment(input: {
  userFirstComment?: string | null;
  trackedFirstComment?: string | null;
  userAlreadyPosted?: boolean;
  trackedAlreadyPosted?: boolean;
}): { text: string | null; postUser: boolean; postTracked: boolean } {
  const user = String(input.userFirstComment || '').trim();
  const tracked = String(input.trackedFirstComment || '').trim();
  const trackedInUser = !!tracked && !!user && tracked.split('\n').every((l) => user.includes(l.replace(/^🔗\s*/, '')));
  const postUser = !!user && !input.userAlreadyPosted;
  const postTracked = !!tracked && !trackedInUser && !input.trackedAlreadyPosted;
  const parts = [
    ...(postUser ? [user] : []),
    ...(postTracked ? [tracked] : []),
  ];
  return { text: parts.length ? parts.join('\n') : null, postUser, postTracked };
}

export interface InjectForPostResult {
  /** Texto final da legenda (caption) já injetado/limpo. */
  text: string;
  placement: TrackedLinkPlacement;
  /** Links curtos criados/reaproveitados (idempotente). */
  links: TrackedLinkDto[];
  /** Texto do 1º comentário com os links (só placement first-comment). */
  firstComment: string | null;
  skipped: boolean;
  reason?: string;
}

// ---------------------------------------------------------------------------
// Serviço
// ---------------------------------------------------------------------------


@Injectable()
export class TrackedLinksService {
  private readonly logger = new Logger(TrackedLinksService.name);
  /** Rate limit em memória do redirect: chave ipHash -> timestamps (ms). */
  private readonly redirectHits = new Map<string, number[]>();

  constructor(private readonly prisma: PrismaService) {}

  // Cast confinado: os modelos TrackedLink/TrackedLinkClick entram no schema
  // pelo integrador; até o client ser regenerado os tipos não existem aqui.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private get db(): any {
    return this.prisma as never;
  }

  /** Base pública dos links curtos (sem barra final). */
  shortBaseUrl(): string {
    const base =
      process.env.TRACKED_LINK_BASE_URL ||
      process.env.FRONTEND_URL ||
      'https://organicat.local';
    return base.replace(/\/+$/, '');
  }

  shortUrl(slug: string): string {
    return `${this.shortBaseUrl()}/l/${slug}`;
  }

  private toDto(link: TrackedLinkRow): TrackedLinkDto {
    return {
      ...link,
      data: (link.data as Record<string, unknown>) || {},
      shortUrl: this.shortUrl(link.slug),
      resolvedUrl: appendUtm(link.targetUrl, link),
      expired: !!link.expiresAt && new Date(link.expiresAt).getTime() <= Date.now(),
    };
  }

  private cleanOptional(value?: string | null, max = 200): string | null {
    const clean = String(value ?? '').trim().slice(0, max);
    return clean || null;
  }

  private parseExpiresAt(value?: string | null): Date | null {
    if (value === undefined || value === null || value === '') return null;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      throw new BadRequestException('Data de expiração inválida.');
    }
    if (date.getTime() <= Date.now()) {
      throw new BadRequestException('A data de expiração precisa estar no futuro.');
    }
    return date;
  }

  private async slugTaken(slug: string, exceptId?: string): Promise<boolean> {
    const found = await this.db.trackedLink.findUnique({
      where: { slug },
      select: { id: true },
    });
    return !!found && found.id !== exceptId;
  }

  private async freshSlug(): Promise<string> {
    for (let attempt = 0; attempt < 12; attempt++) {
      const slug = generateSlug(attempt < 8 ? 7 : 9);
      if (isReservedSlug(slug)) continue;
      if (!(await this.slugTaken(slug))) return slug;
    }
    throw new ConflictException('Não foi possível gerar um slug único. Tente de novo.');
  }

  // -- CRUD (sempre escopado por organização) -------------------------------

  async create(
    organizationId: string,
    createdById: string | undefined,
    input: CreateTrackedLinkInput
  ): Promise<TrackedLinkDto> {
    const target = validateTargetUrl(input.targetUrl, this.shortBaseUrl());
    let slug: string;
    if (input.slug?.trim()) {
      slug = normalizeSlug(input.slug);
      if (await this.slugTaken(slug)) {
        throw new ConflictException(
          `O slug "${slug}" já está em uso. Escolha outro.`
        );
      }
    } else {
      slug = await this.freshSlug();
    }
    const channel = this.cleanOptional(input.channel, 80);
    try {
      const link = await this.db.trackedLink.create({
        data: {
          organizationId,
          brandId: this.cleanOptional(input.brandId, 100),
          slug,
          targetUrl: target.toString(),
          title: this.cleanOptional(input.title, 200),
          postId: this.cleanOptional(input.postId, 100),
          integrationId: this.cleanOptional(input.integrationId, 100),
          channel,
          productId: this.cleanOptional(input.productId, 100),
          templateId: this.cleanOptional(input.templateId, 100),
          variantKey: this.cleanOptional(input.variantKey, 80),
          // UTM automática: canal vira source e medium padrão é social/link.
          utmSource: sanitizeUtm(input.utmSource) || channel,
          utmMedium:
            sanitizeUtm(input.utmMedium) || (channel || input.postId ? 'social' : 'link'),
          utmCampaign: sanitizeUtm(input.utmCampaign),
          utmContent: sanitizeUtm(input.utmContent) || this.cleanOptional(input.variantKey, 80),
          enabled: input.enabled !== false,
          clickCount: 0,
          expiresAt: this.parseExpiresAt(input.expiresAt),
          createdById: createdById || null,
          data: input.data || {},
        },
      });
      return this.toDto(link);
    } catch (e) {
      if ((e as { code?: string })?.code === 'P2002' || e instanceof ConflictException) {
        throw new ConflictException(`O slug "${slug}" já está em uso. Escolha outro.`);
      }
      throw e;
    }
  }

  async list(
    organizationId: string,
    query: {
      search?: string;
      channel?: string;
      brandId?: string;
      postId?: string;
      enabled?: boolean;
      page?: number;
      pageSize?: number;
      sort?: 'recent' | 'clicks' | 'oldest';
    } = {}
  ): Promise<{
    items: TrackedLinkDto[];
    total: number;
    page: number;
    pageSize: number;
  }> {
    const page = Math.max(1, Math.floor(query.page || 1));
    const pageSize = Math.min(100, Math.max(1, Math.floor(query.pageSize || 30)));
    const search = String(query.search || '').trim().slice(0, 120);
    const where: Record<string, unknown> = { organizationId };
    if (query.channel) where.channel = query.channel;
    if (query.brandId) where.brandId = query.brandId;
    if (query.postId) where.postId = query.postId;
    if (query.enabled !== undefined) where.enabled = query.enabled;
    if (search) {
      where.OR = ['slug', 'title', 'targetUrl', 'channel', 'utmCampaign'].map(
        (field) => ({ [field]: { contains: search, mode: 'insensitive' } })
      );
    }
    const orderBy =
      query.sort === 'clicks'
        ? { clickCount: 'desc' }
        : query.sort === 'oldest'
          ? { createdAt: 'asc' }
          : { createdAt: 'desc' };
    const [items, total] = await Promise.all([
      this.db.trackedLink.findMany({
        where,
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.db.trackedLink.count({ where }),
    ]);
    return { items: items.map((l: TrackedLinkRow) => this.toDto(l)), total, page, pageSize };
  }

  private async owned(organizationId: string, id: string): Promise<TrackedLinkRow> {
    const link = await this.db.trackedLink.findFirst({
      where: { id, organizationId },
    });
    if (!link) throw new NotFoundException('Link não encontrado.');
    return link;
  }

  async get(organizationId: string, id: string): Promise<TrackedLinkDto> {
    return this.toDto(await this.owned(organizationId, id));
  }

  async update(
    organizationId: string,
    id: string,
    input: UpdateTrackedLinkInput
  ): Promise<TrackedLinkDto> {
    const current = await this.owned(organizationId, id);
    const data: Record<string, unknown> = {};
    if (input.targetUrl !== undefined) {
      data.targetUrl = validateTargetUrl(input.targetUrl, this.shortBaseUrl()).toString();
    }
    if (input.slug !== undefined && input.slug.trim() !== current.slug) {
      const slug = normalizeSlug(input.slug);
      if (await this.slugTaken(slug, id)) {
        throw new ConflictException(`O slug "${slug}" já está em uso. Escolha outro.`);
      }
      data.slug = slug;
    }
    const optionalFields = [
      'title', 'brandId', 'postId', 'integrationId', 'channel',
      'productId', 'templateId', 'variantKey',
    ] as const;
    for (const field of optionalFields) {
      if (input[field] !== undefined) {
        data[field] = this.cleanOptional(input[field], field === 'title' ? 200 : 100);
      }
    }
    for (const field of ['utmSource', 'utmMedium', 'utmCampaign', 'utmContent'] as const) {
      if (input[field] !== undefined) data[field] = sanitizeUtm(input[field]);
    }
    if (input.enabled !== undefined) data.enabled = !!input.enabled;
    if (input.expiresAt !== undefined) data.expiresAt = this.parseExpiresAt(input.expiresAt);
    if (input.data !== undefined) {
      data.data = { ...((current.data as Record<string, unknown>) || {}), ...input.data };
    }
    try {
      const link = await this.db.trackedLink.update({ where: { id }, data });
      return this.toDto(link);
    } catch (e) {
      if ((e as { code?: string })?.code === 'P2002') {
        throw new ConflictException('Esse slug já está em uso. Escolha outro.');
      }
      throw e;
    }
  }

  async setEnabled(
    organizationId: string,
    id: string,
    enabled: boolean
  ): Promise<TrackedLinkDto> {
    await this.owned(organizationId, id);
    const link = await this.db.trackedLink.update({
      where: { id },
      data: { enabled },
    });
    return this.toDto(link);
  }

  async remove(organizationId: string, id: string): Promise<{ deleted: true }> {
    await this.owned(organizationId, id);
    // Apaga os cliques antes (não dependemos de cascade no schema).
    await this.db.trackedLinkClick.deleteMany({ where: { trackedLinkId: id } });
    await this.db.trackedLink.delete({ where: { id } });
    return { deleted: true };
  }

  // -- Automático por post x canal -------------------------------------------

  /**
   * Cria (ou reaproveita) o link rastreável de um post em um canal.
   * Idempotente por organização+post+canal+destino+variante: republicar ou
   * reeditar o post não gera slug novo, então cliques antigos não se perdem.
   */
  async createForPost(
    organizationId: string,
    input: CreateForPostInput
  ): Promise<TrackedLinkDto> {
    const target = validateTargetUrl(input.targetUrl, this.shortBaseUrl());
    const existing = await this.db.trackedLink.findFirst({
      where: {
        organizationId,
        postId: input.postId,
        channel: input.channel,
        targetUrl: target.toString(),
        variantKey: input.variantKey || null,
      },
    });
    if (existing) return this.toDto(existing);
    try {
      return await this.create(organizationId, input.createdById, {
        targetUrl: target.toString(),
        title: input.title,
        brandId: input.brandId,
        postId: input.postId,
        integrationId: input.integrationId,
        channel: input.channel,
        productId: input.productId,
        templateId: input.templateId,
        variantKey: input.variantKey,
        utmSource: input.channel,
        utmMedium: 'social',
        utmCampaign: input.utmCampaign || `post-${input.postId}`,
        utmContent: input.variantKey || input.channel,
        data: { source: 'post', auto: true },
      });
    } catch (e) {
      // Corrida/retry: índice único parcial (org,post,canal,destino,variante)
      // garante um só link automático — reaproveita o vencedor.
      if ((e as { code?: string })?.code === 'P2002') {
        const winner = await this.db.trackedLink.findFirst({
          where: {
            organizationId,
            postId: input.postId,
            channel: input.channel,
            targetUrl: target.toString(),
            variantKey: input.variantKey || null,
          },
        });
        if (winner) return this.toDto(winner);
      }
      throw e;
    }
  }

  /**
   * Reescreve as URLs de um texto trocando cada uma pelo link curto próprio
   * do post/canal. É o gancho de publicação: chamar no caminho de publish
   * quando a organização optar pelo encurtador próprio (em vez do provedor
   * BYOK). URLs já curtas nossas e inválidas ficam como estão — publicar
   * nunca pode falhar por causa do encurtador.
   */
  async rewriteTextForPost(
    organizationId: string,
    text: string,
    input: Omit<CreateForPostInput, 'targetUrl'>
  ): Promise<string> {
    const urls = Array.from(
      new Set(String(text || '').match(/https?:\/\/[^\s<>"']+/g) || [])
    );
    let out = String(text || '');
    for (const raw of urls) {
      const trailing = raw.match(/[).,;:!?]+$/)?.[0] || '';
      const core = trailing ? raw.slice(0, -trailing.length) : raw;
      try {
        const parsed = new URL(core);
        if (
          parsed.host === new URL(this.shortBaseUrl()).host &&
          /^\/l\//.test(parsed.pathname)
        ) {
          continue;
        }
        const link = await this.createForPost(organizationId, {
          ...input,
          targetUrl: core,
        });
        out = out.split(raw).join(link.shortUrl + trailing);
      } catch (e) {
        this.logger.warn(
          `tracked-links: URL não encurtada no post ${input.postId}: ${(e as Error).message}`
        );
      }
    }
    return out;
  }

  // -- Toggle da organização + injeção na publicação ---------------------------

  /** Padrão da org (default LIGADO). Falha de leitura nunca quebra publish. */
  async getAutoSetting(organizationId: string): Promise<{ trackedLinkAuto: boolean }> {
    try {
      const org = await this.db.organization.findUnique({
        where: { id: organizationId },
        select: { trackedLinkAuto: true },
      });
      return { trackedLinkAuto: org?.trackedLinkAuto !== false };
    } catch (e) {
      this.logger.warn(`tracked-links: leitura do toggle falhou: ${(e as Error).message}`);
      return { trackedLinkAuto: true };
    }
  }

  async setAutoSetting(
    organizationId: string,
    trackedLinkAuto: boolean
  ): Promise<{ trackedLinkAuto: boolean }> {
    const org = await this.db.organization.update({
      where: { id: organizationId },
      data: { trackedLinkAuto: !!trackedLinkAuto },
      select: { trackedLinkAuto: true },
    });
    return { trackedLinkAuto: !!org.trackedLinkAuto };
  }

  /** Efetivo para um post: override booleano do post vence o padrão da org. */
  async isAutoEnabledForPost(
    organizationId: string,
    postOverride?: unknown
  ): Promise<boolean> {
    if (typeof postOverride === 'boolean') return postOverride;
    const { trackedLinkAuto } = await this.getAutoSetting(organizationId);
    return resolveTrackedLinkAuto(trackedLinkAuto, postOverride);
  }

  /**
   * Injeção automática na publicação (por canal). Idempotente: createForPost
   * reaproveita o link (índice único parcial) e texto já com nosso /l/ não é
   * reprocessado — republicar/retry não duplica link nem comentário.
   * - caption: troca cada URL pelo link curto do post/canal.
   * - first-comment (Instagram): legenda sem link clicável — remove a URL
   *   crua da legenda e devolve o(s) link(s) curto(s) p/ o 1º comentário.
   *   Se `firstCommentSupported=false`, pula sem tocar no texto (gracioso).
   * Nunca lança: qualquer falha devolve o texto original.
   */
  async injectForPost(
    organizationId: string,
    text: string,
    input: Omit<CreateForPostInput, 'targetUrl'> & {
      postOverride?: unknown;
      firstCommentSupported?: boolean;
    }
  ): Promise<InjectForPostResult> {
    const placement = trackedLinkPlacement(input.channel);
    const original = String(text || '');
    const skip = (reason: string): InjectForPostResult => ({
      text: original, placement, links: [], firstComment: null,
      skipped: true, reason,
    });
    try {
      if (!(await this.isAutoEnabledForPost(organizationId, input.postOverride))) {
        return skip('disabled');
      }
      if (placement === 'first-comment' && input.firstCommentSupported === false) {
        return skip('first-comment-unsupported');
      }
      const urls = extractUrls(original).filter(({ core }) => {
        try {
          const parsed = new URL(core);
          return !(
            parsed.host === new URL(this.shortBaseUrl()).host &&
            /^\/l\//.test(parsed.pathname)
          );
        } catch {
          return false;
        }
      });
      if (!urls.length) return skip('no-url');
      const links: TrackedLinkDto[] = [];
      let out = original;
      const rawsToStrip: string[] = [];
      for (const { raw, core, trailing } of urls) {
        try {
          const link = await this.createForPost(organizationId, {
            ...input,
            targetUrl: core,
          });
          links.push(link);
          if (placement === 'caption') {
            out = out.split(raw).join(link.shortUrl + trailing);
          } else {
            rawsToStrip.push(raw);
          }
        } catch (e) {
          this.logger.warn(
            `tracked-links: URL não injetada no post ${input.postId}: ${(e as Error).message}`
          );
        }
      }
      if (!links.length) return skip('no-valid-url');
      if (placement === 'first-comment') {
        return {
          text: stripUrlsFromCaption(original, rawsToStrip),
          placement,
          links,
          firstComment: links.map((l) => `🔗 ${l.shortUrl}`).join('\n'),
          skipped: false,
        };
      }
      return { text: out, placement, links, firstComment: null, skipped: false };
    } catch (e) {
      this.logger.warn(
        `tracked-links: injeção pulada no post ${input.postId}: ${(e as Error).message}`
      );
      return skip('error');
    }
  }

  // -- Redirect público --------------------------------------------------------

  /** Janela deslizante em memória: 120 redirects/min por IP (hash). */
  private rateLimited(ipHash: string | null): boolean {
    if (!ipHash) return false;
    const now = Date.now();
    const hits = (this.redirectHits.get(ipHash) || []).filter(
      (t) => now - t < 60_000
    );
    hits.push(now);
    this.redirectHits.set(ipHash, hits);
    if (this.redirectHits.size > 10_000) {
      // Limpeza oportunista para o mapa não crescer sem limite.
      for (const [key, value] of this.redirectHits) {
        if (!value.length || now - value[value.length - 1] >= 60_000) {
          this.redirectHits.delete(key);
        }
      }
    }
    return hits.length > 120;
  }

  /**
   * Resolve um slug para o redirect público. Registra o clique (bots e
   * prefetch são marcados e NÃO incrementam clickCount) e nunca deixa uma
   * falha de escrita quebrar o redirect de quem clicou.
   */
  async resolveRedirect(slug: string, ctx: ClickContext): Promise<RedirectResult> {
    const clean = String(slug || '').trim();
    if (!clean || clean.length > 64 || !/^[A-Za-z0-9_-]+$/.test(clean)) {
      return { status: 'not_found' };
    }
    const ipHash = hashIp(ctx.ip);
    if (this.rateLimited(ipHash)) return { status: 'rate_limited' };

    const link: TrackedLinkRow | null = await this.db.trackedLink.findUnique({
      where: { slug: clean },
    });
    if (!link) return { status: 'not_found' };
    if (!link.enabled) return { status: 'disabled' };
    if (link.expiresAt && new Date(link.expiresAt).getTime() <= Date.now()) {
      return { status: 'expired' };
    }

    const isBot = !!ctx.prefetch || isBotUserAgent(ctx.userAgent);
    const location = appendUtm(link.targetUrl, link);
    try {
      await this.db.trackedLinkClick.create({
        data: {
          organizationId: link.organizationId,
          trackedLinkId: link.id,
          clickedAt: new Date(),
          referrer: this.cleanOptional(ctx.referrer, 512),
          userAgent: this.cleanOptional(ctx.userAgent, 512),
          ipHash,
          country: sanitizeCountry(ctx.country),
          device: parseDevice(ctx.userAgent),
          browser: parseBrowser(ctx.userAgent),
          isBot,
          channel: link.channel,
          postId: link.postId,
          integrationId: link.integrationId,
          variantKey: link.variantKey,
          productId: link.productId,
          brandId: link.brandId,
          data: {
            channel: link.channel,
            postId: link.postId,
            integrationId: link.integrationId,
            variantKey: link.variantKey,
            brandId: link.brandId,
            productId: link.productId,
            prefetch: !!ctx.prefetch,
          },
        },
      });
      if (!isBot) {
        await this.db.trackedLink.update({
          where: { id: link.id },
          data: { clickCount: { increment: 1 }, lastClickedAt: new Date() },
        });
      }
    } catch (e) {
      this.logger.warn(
        `tracked-links: falha ao registrar clique de ${link.slug}: ${(e as Error).message}`
      );
    }
    return { status: 'ok', location, isBot, link };
  }

  /** Traduz o resultado do redirect em exceção HTTP pt-BR (página simples). */
  redirectException(result: RedirectResult): HttpException {
    switch (result.status) {
      case 'disabled':
        return new GoneException('Este link foi desativado.');
      case 'expired':
        return new GoneException('Este link expirou.');
      case 'rate_limited':
        return new HttpException(
          'Muitas requisições. Tente de novo em instantes.',
          HttpStatus.TOO_MANY_REQUESTS
        );
      default:
        return new NotFoundException('Link não encontrado.');
    }
  }

  // -- Analytics (DB-backed) ---------------------------------------------------
  //
  // Nada de agregar cliques crus em memória: dimensões vêm de GROUP BY
  // indexado (colunas desnormalizadas no clique) e o histórico de dias
  // fechados vem do rollup diário (TrackedLinkClickDaily) + eventos crus de
  // hoje. Se o rollup estiver atrasado (soma != contagem crua dos dias
  // fechados), cai para GROUP BY cru da janela inteira — correto sempre,
  // rápido quando o job diário está em dia.

  private utcDayStart(date = new Date()): Date {
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  }

  /**
   * Recomputa o rollup diário de um intervalo [fromDay, toDay] (UTC, inclusivo)
   * a partir dos eventos crus. Idempotente: DELETE do intervalo + INSERT ...
   * ON CONFLICT DO UPDATE com os valores recomputados — rodar 2x = mesmo estado.
   */
  async rollupDaily(
    organizationId: string,
    fromDay: Date,
    toDay: Date
  ): Promise<{ organizationId: string; from: string; to: string }> {
    const from = this.utcDayStart(fromDay);
    const to = this.utcDayStart(toDay);
    const toExclusive = new Date(to.getTime() + 24 * 60 * 60 * 1000);
    await this.db.$executeRaw`
      WITH del AS (
        DELETE FROM "TrackedLinkClickDaily"
        WHERE "organizationId" = ${organizationId}
          AND "day" >= ${from}::date AND "day" < ${toExclusive}::date
        RETURNING 1
      )
      INSERT INTO "TrackedLinkClickDaily"
        ("id","organizationId","day","trackedLinkId","channel","postId",
         "variantKey","productId","clicks","botClicks","createdAt","updatedAt")
      SELECT gen_random_uuid()::text, c."organizationId",
             (c."clickedAt" AT TIME ZONE 'UTC')::date, c."trackedLinkId",
             COALESCE(c."channel",''), COALESCE(c."postId",''),
             COALESCE(c."variantKey",''), COALESCE(c."productId",''),
             COUNT(*) FILTER (WHERE NOT c."isBot")::int,
             COUNT(*) FILTER (WHERE c."isBot")::int, NOW(), NOW()
      FROM "TrackedLinkClick" c
      WHERE c."organizationId" = ${organizationId}
        AND c."clickedAt" >= ${from} AND c."clickedAt" < ${toExclusive}
      GROUP BY c."organizationId", (c."clickedAt" AT TIME ZONE 'UTC')::date,
               c."trackedLinkId", COALESCE(c."channel",''),
               COALESCE(c."postId",''), COALESCE(c."variantKey",''),
               COALESCE(c."productId",'')
      ON CONFLICT ("organizationId","day","trackedLinkId","channel","postId","variantKey","productId")
      DO UPDATE SET "clicks" = EXCLUDED."clicks",
                    "botClicks" = EXCLUDED."botClicks",
                    "updatedAt" = NOW()`;
    return {
      organizationId,
      from: from.toISOString().slice(0, 10),
      to: to.toISOString().slice(0, 10),
    };
  }

  /** Job diário: recomputa os últimos N dias fechados + hoje (janela de atraso). */
  async rollupRecentDays(organizationId: string, days = 3) {
    const today = this.utcDayStart();
    const from = new Date(today.getTime() - Math.max(1, days) * 24 * 60 * 60 * 1000);
    return this.rollupDaily(organizationId, from, today);
  }

  async stats(
    organizationId: string,
    query: { days?: number; linkId?: string; page?: number; pageSize?: number } = {}
  ) {
    const days = Math.min(365, Math.max(1, Math.floor(query.days || 30)));
    const page = Math.max(1, Math.floor(query.page || 1));
    const pageSize = Math.min(100, Math.max(1, Math.floor(query.pageSize || 20)));
    const today = this.utcDayStart();
    const since = new Date(today.getTime() - (days - 1) * 24 * 60 * 60 * 1000);
    if (query.linkId) await this.owned(organizationId, query.linkId);
    const linkFilter = query.linkId ? { trackedLinkId: query.linkId } : {};
    const rawWhere = {
      organizationId,
      clickedAt: { gte: since },
      ...linkFilter,
    };
    const humanWhere = { ...rawWhere, isBot: false };

    // Cobertura do rollup nos dias fechados [since, today).
    const [rollupPast, rawPastHuman] = await Promise.all([
      this.db.trackedLinkClickDaily.aggregate({
        where: {
          organizationId,
          day: { gte: since, lt: today },
          ...linkFilter,
        },
        _sum: { clicks: true, botClicks: true },
      }),
      this.db.trackedLinkClick.count({
        where: {
          organizationId,
          clickedAt: { gte: since, lt: today },
          isBot: false,
          ...linkFilter,
        },
      }),
    ]);
    const useRollup =
      days > 1 && (rollupPast?._sum?.clicks || 0) === rawPastHuman;

    type Bucket = { key: string; clicks: number };
    const label = (v: unknown) => String(v ?? '').trim() || 'sem identificação';
    // Dimensão via rollup (dias fechados) + cru (hoje), ou GROUP BY cru total.
    const dimension = async (
      field: 'channel' | 'postId' | 'variantKey' | 'productId' | 'trackedLinkId',
      take: number,
      skip = 0
    ): Promise<Bucket[]> => {
      if (!useRollup) {
        const rows = await this.db.trackedLinkClick.groupBy({
          by: [field],
          where: humanWhere,
          _count: { _all: true },
          orderBy: { _count: { [field]: 'desc' } },
          take,
          skip,
        });
        return rows.map((r: any) => ({
          key: label(r[field]),
          clicks: r._count?._all || 0,
        }));
      }
      const [rollupRows, todayRows] = await Promise.all([
        this.db.trackedLinkClickDaily.groupBy({
          by: [field],
          where: { organizationId, day: { gte: since, lt: today }, ...linkFilter },
          _sum: { clicks: true },
        }),
        this.db.trackedLinkClick.groupBy({
          by: [field],
          where: {
            organizationId,
            clickedAt: { gte: today },
            isBot: false,
            ...linkFilter,
          },
          _count: { _all: true },
        }),
      ]);
      const merged = new Map<string, number>();
      for (const r of rollupRows) {
        const key = label(r[field]);
        merged.set(key, (merged.get(key) || 0) + (r._sum?.clicks || 0));
      }
      for (const r of todayRows) {
        const key = label(r[field]);
        merged.set(key, (merged.get(key) || 0) + (r._count?._all || 0));
      }
      return Array.from(merged.entries())
        .map(([key, clicks]) => ({ key, clicks }))
        .filter((b) => b.clicks > 0)
        .sort((a, b) => b.clicks - a.clicks)
        .slice(skip, skip + take);
    };
    // Dimensões sem rollup (device/browser/country): GROUP BY cru indexado.
    const rawDimension = async (
      field: 'device' | 'browser' | 'country',
      take: number
    ): Promise<Bucket[]> => {
      const rows = await this.db.trackedLinkClick.groupBy({
        by: [field],
        where: humanWhere,
        _count: { _all: true },
        orderBy: { _count: { [field]: 'desc' } },
        take,
      });
      return rows.map((r: any) => ({
        key: label(r[field]),
        clicks: r._count?._all || 0,
      }));
    };

    const byDayMap = new Map<string, { clicks: number; bots: number }>();
    for (let i = days - 1; i >= 0; i--) {
      const day = new Date(today.getTime() - i * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10);
      byDayMap.set(day, { clicks: 0, bots: 0 });
    }
    const fillByDay = async () => {
      if (useRollup) {
        const [rollupDays, todayCounts] = await Promise.all([
          this.db.trackedLinkClickDaily.groupBy({
            by: ['day'],
            where: { organizationId, day: { gte: since, lt: today }, ...linkFilter },
            _sum: { clicks: true, botClicks: true },
          }),
          this.db.trackedLinkClick.groupBy({
            by: ['isBot'],
            where: { organizationId, clickedAt: { gte: today }, ...linkFilter },
            _count: { _all: true },
          }),
        ]);
        for (const r of rollupDays) {
          const key = new Date(r.day).toISOString().slice(0, 10);
          byDayMap.set(key, {
            clicks: r._sum?.clicks || 0,
            bots: r._sum?.botClicks || 0,
          });
        }
        const todayKey = today.toISOString().slice(0, 10);
        const entry = { clicks: 0, bots: 0 };
        for (const r of todayCounts) {
          if (r.isBot) entry.bots = r._count?._all || 0;
          else entry.clicks = r._count?._all || 0;
        }
        byDayMap.set(todayKey, entry);
        return;
      }
      // Fallback: agregação por dia no SQL (date_trunc), nunca em memória.
      const rows: { day: Date | string; clicks: number; bots: number }[] =
        query.linkId
          ? await this.db.$queryRaw`
              SELECT (("clickedAt" AT TIME ZONE 'UTC')::date) AS day,
                     COUNT(*) FILTER (WHERE NOT "isBot")::int AS clicks,
                     COUNT(*) FILTER (WHERE "isBot")::int AS bots
              FROM "TrackedLinkClick"
              WHERE "organizationId" = ${organizationId}
                AND "trackedLinkId" = ${query.linkId}
                AND "clickedAt" >= ${since}
              GROUP BY day ORDER BY day`
          : await this.db.$queryRaw`
              SELECT (("clickedAt" AT TIME ZONE 'UTC')::date) AS day,
                     COUNT(*) FILTER (WHERE NOT "isBot")::int AS clicks,
                     COUNT(*) FILTER (WHERE "isBot")::int AS bots
              FROM "TrackedLinkClick"
              WHERE "organizationId" = ${organizationId}
                AND "clickedAt" >= ${since}
              GROUP BY day ORDER BY day`;
      for (const r of rows) {
        byDayMap.set(new Date(r.day).toISOString().slice(0, 10), {
          clicks: Number(r.clicks) || 0,
          bots: Number(r.bots) || 0,
        });
      }
    };

    const [
      humanClicks,
      botClicks,
      uniqueRows,
      byChannel,
      byPost,
      byVariant,
      byProduct,
      byDevice,
      byBrowser,
      byCountry,
      topBuckets,
      totalLinks,
      activeLinks,
      clickSum,
    ] = await Promise.all([
      this.db.trackedLinkClick.count({ where: humanWhere }),
      this.db.trackedLinkClick.count({ where: { ...rawWhere, isBot: true } }),
      query.linkId
        ? this.db.$queryRaw`
            SELECT COUNT(DISTINCT "ipHash")::int AS uniques
            FROM "TrackedLinkClick"
            WHERE "organizationId" = ${organizationId}
              AND "trackedLinkId" = ${query.linkId}
              AND "clickedAt" >= ${since} AND NOT "isBot"`
        : this.db.$queryRaw`
            SELECT COUNT(DISTINCT "ipHash")::int AS uniques
            FROM "TrackedLinkClick"
            WHERE "organizationId" = ${organizationId}
              AND "clickedAt" >= ${since} AND NOT "isBot"`,
      dimension('channel', 50),
      dimension('postId', pageSize, (page - 1) * pageSize),
      dimension('variantKey', 50),
      dimension('productId', 50),
      rawDimension('device', 20),
      rawDimension('browser', 20),
      rawDimension('country', 20),
      dimension('trackedLinkId', pageSize, (page - 1) * pageSize),
      this.db.trackedLink.count({ where: { organizationId } }),
      this.db.trackedLink.count({ where: { organizationId, enabled: true } }),
      this.db.trackedLink.aggregate({
        where: { organizationId },
        _sum: { clickCount: true },
      }),
      fillByDay(),
    ]);

    const topIds = topBuckets.filter((b) => b.key !== 'sem identificação');
    const topLinksRaw = topIds.length
      ? await this.db.trackedLink.findMany({
          where: { organizationId, id: { in: topIds.map((t) => t.key) } },
        })
      : [];
    const topById = new Map<string, TrackedLinkRow>(
      topLinksRaw.map((l: TrackedLinkRow) => [l.id, l])
    );
    const topLinks = topIds
      .filter((t) => topById.has(t.key))
      .map((t) => ({ ...this.toDto(topById.get(t.key)!), clicksInPeriod: t.clicks }));

    return {
      days,
      since: since.toISOString(),
      truncated: false,
      source: useRollup ? 'rollup+raw-today' : 'raw-groupby',
      page,
      pageSize,
      totalLinks,
      activeLinks,
      totalClicksAllTime: clickSum?._sum?.clickCount || 0,
      clicksInPeriod: humanClicks,
      botClicksInPeriod: botClicks,
      uniqueVisitorsApprox: Number(uniqueRows?.[0]?.uniques) || 0,
      byDay: Array.from(byDayMap.entries()).map(([date, v]) => ({
        date,
        clicks: v.clicks,
        bots: v.bots,
      })),
      byChannel,
      byPost,
      byVariant,
      byProduct,
      byDevice,
      byBrowser,
      byCountry,
      topLinks,
    };
  }
}
