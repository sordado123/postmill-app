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
// Serviço
// ---------------------------------------------------------------------------

const MAX_STATS_CLICKS = 50_000;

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
      if ((e as { code?: string })?.code === 'P2002') {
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
    return this.create(organizationId, input.createdById, {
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
          data: {
            channel: link.channel,
            postId: link.postId,
            integrationId: link.integrationId,
            variantKey: link.variantKey,
            brandId: link.brandId,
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

  // -- Analytics ---------------------------------------------------------------

  /**
   * Estatísticas da organização (ou de um link) nos últimos N dias.
   * Agrega em memória sobre os cliques da janela (teto MAX_STATS_CLICKS com
   * flag `truncated`); canal/post/variante vêm do snapshot gravado no clique.
   */
  async stats(
    organizationId: string,
    query: { days?: number; linkId?: string } = {}
  ) {
    const days = Math.min(365, Math.max(1, Math.floor(query.days || 30)));
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const where: Record<string, unknown> = {
      organizationId,
      clickedAt: { gte: since },
    };
    if (query.linkId) {
      await this.owned(organizationId, query.linkId);
      where.trackedLinkId = query.linkId;
    }
    const clicks = await this.db.trackedLinkClick.findMany({
      where,
      orderBy: { clickedAt: 'desc' },
      take: MAX_STATS_CLICKS + 1,
      select: {
        trackedLinkId: true,
        clickedAt: true,
        ipHash: true,
        country: true,
        device: true,
        browser: true,
        isBot: true,
        data: true,
      },
    });
    const truncated = clicks.length > MAX_STATS_CLICKS;
    const rows = truncated ? clicks.slice(0, MAX_STATS_CLICKS) : clicks;

    const byDayMap = new Map<string, { clicks: number; bots: number }>();
    for (let i = days - 1; i >= 0; i--) {
      const day = new Date(Date.now() - i * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10);
      byDayMap.set(day, { clicks: 0, bots: 0 });
    }
    const bucket = (map: Map<string, number>, key: unknown) => {
      const label = String(key || '').trim() || 'sem identificação';
      map.set(label, (map.get(label) || 0) + 1);
    };
    const byChannel = new Map<string, number>();
    const byPost = new Map<string, number>();
    const byVariant = new Map<string, number>();
    const byDevice = new Map<string, number>();
    const byBrowser = new Map<string, number>();
    const byCountry = new Map<string, number>();
    const byLink = new Map<string, number>();
    const visitors = new Set<string>();
    let humanClicks = 0;
    let botClicks = 0;

    for (const click of rows) {
      const day = new Date(click.clickedAt).toISOString().slice(0, 10);
      const dayBucket = byDayMap.get(day) || { clicks: 0, bots: 0 };
      if (click.isBot) {
        botClicks++;
        dayBucket.bots++;
      } else {
        humanClicks++;
        dayBucket.clicks++;
        if (click.ipHash) visitors.add(click.ipHash);
        const data = (click.data || {}) as Record<string, unknown>;
        bucket(byChannel, data.channel);
        bucket(byPost, data.postId);
        bucket(byVariant, data.variantKey);
        bucket(byDevice, click.device);
        bucket(byBrowser, click.browser);
        bucket(byCountry, click.country);
        bucket(byLink, click.trackedLinkId);
      }
      byDayMap.set(day, dayBucket);
    }

    const toList = (map: Map<string, number>) =>
      Array.from(map.entries())
        .map(([key, clicksCount]) => ({ key, clicks: clicksCount }))
        .sort((a, b) => b.clicks - a.clicks);

    const topIds = toList(byLink).slice(0, 10);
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

    const [totalLinks, activeLinks, clickSum] = await Promise.all([
      this.db.trackedLink.count({ where: { organizationId } }),
      this.db.trackedLink.count({ where: { organizationId, enabled: true } }),
      this.db.trackedLink.aggregate({
        where: { organizationId },
        _sum: { clickCount: true },
      }),
    ]);

    return {
      days,
      since: since.toISOString(),
      truncated,
      totalLinks,
      activeLinks,
      totalClicksAllTime: clickSum?._sum?.clickCount || 0,
      clicksInPeriod: humanClicks,
      botClicksInPeriod: botClicks,
      uniqueVisitorsApprox: visitors.size,
      byDay: Array.from(byDayMap.entries()).map(([date, v]) => ({
        date,
        clicks: v.clicks,
        bots: v.bots,
      })),
      byChannel: toList(byChannel),
      byPost: toList(byPost).slice(0, 20),
      byVariant: toList(byVariant),
      byDevice: toList(byDevice),
      byBrowser: toList(byBrowser),
      byCountry: toList(byCountry).slice(0, 20),
      topLinks,
    };
  }
}
