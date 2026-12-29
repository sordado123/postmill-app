import { z } from 'zod';

// Organicat Phase 8 core (pure, deterministic, no paid AI).
// Intent classification is keyword-based pt-BR; BYOK AI refinement is an
// optional stub in the service layer and never required for this slice.

const text = (max: number) => z.string().trim().max(max);
const slugPart = /^[a-z0-9][a-z0-9_-]*$/;

export const crmStages = [
  'NOVO',
  'QUALIFICADO',
  'PROPOSTA',
  'CLIENTE',
  'POS_VENDA',
  'PERDIDO',
] as const;
export type CrmStage = (typeof crmStages)[number];
export const consentStatuses = ['UNKNOWN', 'GRANTED', 'REVOKED'] as const;
export type ConsentStatus = (typeof consentStatuses)[number];
export const intents = [
  'COMPRA',
  'PRECO',
  'SUPORTE',
  'RECLAMACAO',
  'AGENDAMENTO',
  'ELOGIO',
  'SPAM',
  'OUTRO',
] as const;
export type Intent = (typeof intents)[number];

const stageFlow: Record<CrmStage, CrmStage[]> = {
  NOVO: ['QUALIFICADO', 'PERDIDO'],
  QUALIFICADO: ['PROPOSTA', 'PERDIDO', 'NOVO'],
  PROPOSTA: ['CLIENTE', 'PERDIDO', 'QUALIFICADO'],
  CLIENTE: ['POS_VENDA', 'PERDIDO'],
  POS_VENDA: ['CLIENTE', 'PERDIDO'],
  PERDIDO: ['NOVO'],
};
export const canTransitionStage = (from: CrmStage, to: CrmStage) =>
  from === to || stageFlow[from].includes(to);
export const canContact = (consent: ConsentStatus) => consent === 'GRANTED';

const normalize = (value: string) =>
  value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

const intentKeywords: Record<Exclude<Intent, 'OUTRO'>, string[]> = {
  RECLAMACAO: [
    'reclamacao',
    'nao chegou',
    'atrasado',
    'atraso',
    'quebrado',
    'defeito',
    'reembolso',
    'estorno',
    'cancelar',
    'pessimo',
    'horrivel',
    'fraude',
    'golpe',
    'procon',
  ],
  SPAM: [
    'ganhe dinheiro',
    'renda extra garantida',
    'clique aqui e ganhe',
    'bitcoin gratis',
    'emprestimo aprovado',
    'seguidores baratos',
  ],
  COMPRA: [
    'quero comprar',
    'comprar',
    'fechar pedido',
    'fazer pedido',
    'quero esse',
    'quero essa',
    'manda o link',
    'link de pagamento',
    'pix',
    'checkout',
  ],
  PRECO: [
    'preco',
    'valor',
    'quanto custa',
    'quanto e',
    'desconto',
    'promocao',
    'cupom',
    'parcela',
    'frete',
  ],
  AGENDAMENTO: [
    'agendar',
    'agendamento',
    'marcar horario',
    'horario disponivel',
    'reservar',
    'consulta',
  ],
  SUPORTE: [
    'nao consigo',
    'erro',
    'ajuda',
    'suporte',
    'nao funciona',
    'problema',
    'duvida',
    'como faco',
  ],
  ELOGIO: [
    'parabens',
    'adorei',
    'amei',
    'excelente',
    'muito bom',
    'recomendo',
    'obrigado',
    'obrigada',
  ],
};
// Complaints and spam outrank commercial signals: a complaint mentioning a
// refund must route to a human, never to an automated sales reply.
const intentPriority: Intent[] = [
  'RECLAMACAO',
  'SPAM',
  'COMPRA',
  'PRECO',
  'AGENDAMENTO',
  'SUPORTE',
  'ELOGIO',
  'OUTRO',
];

export interface IntentResult {
  intent: Intent;
  confidence: number;
  matched: string[];
  route: 'HUMAN' | 'SALES' | 'IGNORE' | 'INBOX';
  autoReplyAllowed: boolean;
}

// Keyword match on word boundaries (audit D-14): substring matching made
// "pixel" a purchase ("pix") and "valores" a price question ("valor").
// Multi-word phrases match as a phrase between boundaries. A short keyword
// also matches its common pt-BR inflections via the keyword list itself.
const keywordPattern = (keyword: string) =>
  new RegExp(
    '(^|[^a-z0-9])' +
      keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') +
      '([^a-z0-9]|$)',
  );
// Negated commercial intent ("não quero comprar", "sem interesse em comprar")
// must not route to sales or auto-reply; it falls through to other intents.
const negatedCommercial =
  /(^|[^a-z0-9])(nao|nunca|jamais|sem interesse|desisti)( [a-z]+){0,3} (comprar|compra|pedido|preco|valor|agendar|reservar)([^a-z0-9]|$)/;

export function classifyIntent(
  content: string,
  opts: { permitted: boolean; consent: ConsentStatus },
): IntentResult {
  const body = normalize(content || '');
  const hits = new Map<Intent, string[]>();
  for (const [intent, words] of Object.entries(intentKeywords) as [
    Intent,
    string[],
  ][]) {
    const matched = words.filter((w) => keywordPattern(w).test(body));
    if (matched.length) hits.set(intent, matched);
  }
  const negated = negatedCommercial.test(body);
  if (negated) {
    hits.delete('COMPRA');
    hits.delete('PRECO');
    hits.delete('AGENDAMENTO');
  }
  const intent = intentPriority.find((i) => hits.has(i)) ?? 'OUTRO';
  const matched = hits.get(intent) ?? [];
  // Heuristic score only (keyword count), not a calibrated probability;
  // consumers must not present it as model confidence (audit D-14).
  const confidence =
    intent === 'OUTRO' ? 0.3 : Math.min(0.95, 0.55 + matched.length * 0.15);
  const route: IntentResult['route'] =
    intent === 'SPAM'
      ? 'IGNORE'
      : intent === 'RECLAMACAO' || intent === 'SUPORTE'
        ? 'HUMAN'
        : intent === 'COMPRA' || intent === 'PRECO'
          ? 'SALES'
          : 'INBOX';
  // Automatic replies only where the channel permits it, consent is granted,
  // and the intent is low-risk. Complaints/support/spam never auto-reply.
  const autoReplyAllowed =
    !negated &&
    opts.permitted &&
    canContact(opts.consent) &&
    ['PRECO', 'AGENDAMENTO', 'ELOGIO'].includes(intent);
  return { intent, confidence, matched, route, autoReplyAllowed };
}

// ---- UTM / QR -------------------------------------------------------------
/** Normalize a UTM slug part: 'Instagram'/'Black Friday' -> slug, never reject. */
export const slugifyUtmPart = (value: string) =>
  normalize(value)
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
const utmSlug = (max: number) =>
  text(max)
    .transform(slugifyUtmPart)
    .refine((v) => slugPart.test(v), 'UTM inválido.');
export const utmSchema = z
  .object({
    source: utmSlug(80).optional(),
    medium: utmSlug(80).optional(),
    campaign: utmSlug(120).optional(),
    term: text(120).optional(),
    content: text(120).optional(),
  })
  .strict();
export type Utm = z.infer<typeof utmSchema>;

export function buildTrackedUrl(baseUrl: string, utm: Utm = {}): string {
  const url = new URL(baseUrl);
  if (!['http:', 'https:'].includes(url.protocol))
    throw new Error('URL deve ser http(s).');
  for (const [key, value] of Object.entries(utm)) {
    if (value) url.searchParams.set('utm_' + key, value);
  }
  return url.toString();
}
/** QR payload is simply the tracked URL; rendering uses the frontend qrcode lib. */
export const qrPayload = buildTrackedUrl;

export function parseUtm(params: Record<string, unknown>): Utm {
  // Per-field (audit M4): normalize case/spaces instead of rejecting, and
  // drop only the invalid field — one bad value never discards all UTM.
  const out: Record<string, string> = {};
  for (const key of ['source', 'medium', 'campaign', 'term', 'content']) {
    const value = params['utm_' + key] ?? params[key];
    if (typeof value !== 'string' || !value.trim()) continue;
    const cleaned = ['source', 'medium', 'campaign'].includes(key)
      ? slugifyUtmPart(value.trim())
      : value.trim().slice(0, 120);
    if (cleaned) out[key] = cleaned;
  }
  const parsed = utmSchema.safeParse(out);
  if (parsed.success) return parsed.data;
  const bad = new Set(parsed.error.issues.map((i) => String(i.path[0])));
  for (const key of bad) delete out[key];
  const retry = utmSchema.safeParse(out);
  return retry.success ? retry.data : {};
}

// ---- Pages / catalog / forms / personalization ----------------------------
const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/);
/**
 * HTTPS-only allowlist for URLs rendered on public pages. `z.string().url()`
 * alone accepts `javascript:`/`data:` values in some zod versions, which
 * become stored click-XSS when rendered as `<a href>` (audit 2026-12-28,
 * commerce M1). Parsing with `URL` also rejects whitespace/control-char
 * smuggling (`java\tscript:`) and hostless forms (`https:javascript:…`).
 */
export const isHttpsUrl = (value: string): boolean => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !!url.hostname;
  } catch {
    return false;
  }
};
const httpsUrl = (message: string) =>
  z.string().trim().max(2000).refine(isHttpsUrl, message);
export const personalizationSchema = z
  .object({
    displayName: text(120),
    primaryColor: hexColor.default('#111827'),
    accentColor: hexColor.default('#16a34a'),
    logoUrl: z
      .union([z.literal(''), httpsUrl('Logo deve ser HTTPS.')])
      .default(''),
    portalWelcome: text(500).default(''),
  })
  .strict();
export type Personalization = z.infer<typeof personalizationSchema>;
export const defaultPersonalization = (name = ''): Personalization =>
  // A brand name over the displayName cap must degrade to a truncated
  // default, never 500 the workspace/portal (audit L7).
  personalizationSchema.parse({
    displayName: String(name ?? '').slice(0, 120),
  });

export const salesPageSchema = z
  .object({
    title: text(160).min(1),
    headline: text(240).default(''),
    description: text(2000).default(''),
    catalog: z
      .array(
        z
          .object({
            id: text(80).min(1),
            name: text(160).min(1),
            priceCents: z.number().int().min(0).max(100000000).nullable(),
            // Rendered as <a href> on the public page: HTTPS allowlist only (M1).
            url: z
              .union([
                z.literal(''),
                httpsUrl('URL do produto deve ser HTTPS.'),
              ])
              .default(''),
            description: text(500).default(''),
          })
          .strict(),
      )
      .max(100)
      .default([]),
    formFields: z
      .array(
        z
          .object({
            key: text(60).regex(slugPart),
            label: text(120).min(1),
            type: z.enum(['text', 'email', 'phone', 'textarea']),
            required: z.boolean().default(false),
          })
          .strict(),
      )
      .max(20)
      .default([]),
    collectConsent: z.boolean().default(true),
    utm: utmSchema.default({}),
  })
  .strict()
  .superRefine((data, ctx) => {
    // Duplicate keys/ids silently shadow each other in the public form and
    // catalog rendering (audit L7): reject instead of storing ambiguity.
    if (
      new Set(data.catalog.map((item) => item.id)).size !== data.catalog.length
    )
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['catalog'],
        message: 'Produto repetido no catálogo.',
      });
    if (
      new Set(data.formFields.map((field) => field.key)).size !==
      data.formFields.length
    )
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['formFields'],
        message: 'Campo de formulário repetido.',
      });
  });
export type SalesPageData = z.infer<typeof salesPageSchema>;

/**
 * Parse a page row stored before the HTTPS allowlist existed: non-HTTPS
 * catalog URLs are stripped instead of 500-ing the public page (and never
 * reach the rendered href). Writes still go through the strict schema.
 */
export function parseStoredSalesPage(data: unknown): SalesPageData {
  const raw = (
    data && typeof data === 'object'
      ? { ...(data as Record<string, unknown>) }
      : {}
  ) as Record<string, unknown>;
  if (Array.isArray(raw.catalog)) {
    raw.catalog = raw.catalog.map((item) =>
      item && typeof item === 'object'
        ? {
            ...(item as Record<string, unknown>),
            url: isHttpsUrl(String((item as Record<string, unknown>).url ?? ''))
              ? (item as Record<string, unknown>).url
              : '',
          }
        : item,
    );
  }
  const parsed = salesPageSchema.safeParse(raw);
  if (parsed.success) return parsed.data;
  // One corrupt stored row degrades to an empty page instead of 500-ing
  // the workspace/portal/public page for everyone (audit L7). Writes still
  // go through the strict schema, so this never persists the fallback.
  return salesPageSchema.parse({ title: 'Página' });
}

export const slugify = (value: string) =>
  normalize(value)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'pagina';

/**
 * Spreadsheet formula-injection guard for any future CSV export (audit
 * L6): a cell starting with = + - @ (or tab/CR before them) executes as a
 * formula when opened in Excel/Sheets. Prefix with a single quote, the
 * standard neutralization. Stored values are NOT rewritten on import —
 * externalId matching must stay exact — sanitize at export time only.
 */
export const sanitizeCsvCell = (value: unknown): string => {
  const cell = String(value ?? '');
  return /^[\t\r]*[=+\-@]/.test(cell) ? "'" + cell : cell;
};

// ---- A/B experiments --------------------------------------------------------
export const experimentSchema = z
  .object({
    hypothesis: text(1000).default(''),
    variants: z
      .array(
        z
          .object({
            key: text(40).regex(slugPart),
            label: text(120).min(1),
            weight: z.number().int().min(1).max(100),
            headline: text(240).default(''),
          })
          .strict(),
      )
      .min(2)
      .max(4),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (new Set(data.variants.map((v) => v.key)).size !== data.variants.length)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Variante repetida.',
      });
  });
export type ExperimentData = z.infer<typeof experimentSchema>;

function fnv1a(value: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}
/** Deterministic, stable assignment: same visitor always sees same variant. */
export function assignVariant(
  experimentId: string,
  visitorKey: string,
  variants: ExperimentData['variants'],
): string {
  // Exported helper: schema guards writes, but an empty/zero-weight list
  // must fail loudly instead of crashing on variants[-1] (audit D-14).
  if (!variants.length) throw new Error('Experimento sem variantes.');
  const total = variants.reduce((sum, v) => sum + v.weight, 0);
  if (!(total > 0)) throw new Error('Variantes sem peso positivo.');
  let bucket = fnv1a(experimentId + ':' + visitorKey) % total;
  for (const variant of variants) {
    if (bucket < variant.weight) return variant.key;
    bucket -= variant.weight;
  }
  return variants[variants.length - 1].key;
}

/** `count` lets callers pass SQL groupBy aggregates instead of raw rows. */
export interface PageEventLike {
  kind: string;
  variant?: string | null;
  count?: number;
}
export function experimentResults(
  variants: ExperimentData['variants'],
  events: PageEventLike[],
  minViews = 30,
  opts: { truncated?: boolean } = {},
) {
  const sum = (variantKey: string, kinds: string[]) =>
    events
      .filter((e) => e.variant === variantKey && kinds.includes(e.kind))
      .reduce((total, e) => total + (e.count ?? 1), 0);
  const rows = variants.map((variant) => {
    const views = sum(variant.key, ['VIEW']);
    const conversions = sum(variant.key, ['SUBMIT', 'CONVERSION']);
    // Conversions can exceed views when events arrive without a tracked
    // view; cap the rate but flag it instead of hiding the anomaly.
    return {
      key: variant.key,
      label: variant.label,
      views,
      conversions,
      rate: views ? Math.min(1, conversions / views) : null,
      conversionsExceedViews: conversions > views,
    };
  });
  const enough = rows.every((r) => r.views >= minViews);
  const sorted = [...rows]
    .filter((r) => r.rate !== null)
    .sort((a, b) => (b.rate ?? 0) - (a.rate ?? 0));
  const winner =
    enough && sorted.length > 1 && (sorted[0].rate ?? 0) > (sorted[1].rate ?? 0)
      ? sorted[0].key
      : null;
  const control = rows[0];
  return {
    variants: rows,
    minViews,
    enoughData: enough,
    // True when computed over a capped sample: numbers are partial, not totals.
    truncated: !!opts.truncated,
    winner,
    upliftVsControl: rows.map((r) =>
      r.rate === null || !control.rate
        ? null
        : (r.rate - control.rate) / control.rate,
    ),
    note: enough
      ? 'Amostra mínima atingida; resultado apenas direcional, sem teste de significância nem alegação causal automática.'
      : 'Dados insuficientes: resultado indisponível, não zero.',
  };
}

// ---- Sales import (manual CSV/JSON; no external connector) -----------------
export const saleStatuses = ['PAID', 'PENDING', 'REFUNDED'] as const;
export interface SaleInput {
  externalId: string;
  amountCents: number;
  status: (typeof saleStatuses)[number];
  occurredAt: string;
  email?: string;
  utm: Utm;
}

function parseAmountCents(row: Record<string, unknown>): number | null {
  if (typeof row.amountCents === 'number' && Number.isFinite(row.amountCents))
    return Math.round(row.amountCents);
  const raw = row.amountCents ?? row.amount ?? row.valor;
  if (raw === undefined || raw === null || raw === '') return null;
  const cleaned = String(raw)
    .replace(/[R$\s]/g, '')
    .replace(/\.(?=\d{3}(\D|$))/g, '')
    .replace(',', '.');
  const value = Number(cleaned);
  if (!Number.isFinite(value)) return null;
  // amountCents column is already cents; amount/valor is reais.
  return row.amountCents !== undefined
    ? Math.round(value)
    : Math.round(value * 100);
}

/** Sanity cap per imported sale (R$ 1.000.000,00); also keeps Prisma Int safe. */
export const MAX_SALE_AMOUNT_CENTS = 100000000;
export const MAX_SALES_IMPORT_ROWS = 5000;
export const MAX_SALES_CSV_HEADERS = 32;

function toSale(row: Record<string, unknown>): SaleInput | null {
  // Strict, no silent coercion (audit M2/M3): bad status/date/amount/e-mail
  // counts as invalid instead of becoming PENDING/now/overflow downstream.
  for (const value of Object.values(row))
    if (typeof value === 'string' && value.length > 2000) return null;
  const externalId = String(
    row.externalId ?? row.id ?? row.pedido ?? '',
  ).trim();
  const amountCents = parseAmountCents(row);
  if (!externalId || externalId.length > 160) return null;
  if (
    amountCents === null ||
    amountCents < 0 ||
    amountCents > MAX_SALE_AMOUNT_CENTS
  )
    return null;
  const statusRaw =
    row.status === undefined || row.status === ''
      ? 'PAID'
      : String(row.status).trim().toUpperCase();
  if (!(saleStatuses as readonly string[]).includes(statusRaw)) return null;
  const whenRaw = row.occurredAt ?? row.date ?? row.data;
  if (typeof whenRaw !== 'string' || !whenRaw.trim()) return null;
  const when = new Date(whenRaw);
  // Reject unparseable and future dates (1-day clock-skew allowance): a
  // silently-now date corrupts cohorts/retention.
  if (Number.isNaN(when.getTime()) || when.getTime() > Date.now() + 86400000)
    return null;
  let email: string | undefined;
  if (row.email !== undefined && row.email !== '') {
    if (typeof row.email !== 'string') return null;
    email = row.email.trim().toLowerCase();
    if (email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      return null;
  }
  return {
    externalId,
    amountCents,
    status: statusRaw as SaleInput['status'],
    occurredAt: when.toISOString(),
    email,
    utm: parseUtm(row),
  };
}

export function parseSalesCsv(csv: string): {
  sales: SaleInput[];
  invalid: number;
  truncated: number;
} {
  const lines = csv.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return { sales: [], invalid: 0, truncated: 0 };
  const delimiter = lines[0].includes(';') ? ';' : ',';
  const headers = lines[0].split(delimiter).map((h) => h.trim());
  // Header-count cap (audit M2): unbounded headers x rows is quadratic CPU.
  if (headers.length > MAX_SALES_CSV_HEADERS)
    return { sales: [], invalid: lines.length - 1, truncated: 0 };
  const sales: SaleInput[] = [];
  let invalid = 0;
  const truncated = Math.max(0, lines.length - 1 - MAX_SALES_IMPORT_ROWS);
  for (const line of lines.slice(1, 1 + MAX_SALES_IMPORT_ROWS)) {
    const cells = line
      .split(delimiter)
      .map((c) => c.trim().replace(/^"|"$/g, ''));
    const row: Record<string, unknown> = {};
    headers.forEach((h, i) => {
      row[h] = cells[i];
    });
    const sale = toSale(row);
    if (sale) sales.push(sale);
    else invalid++;
  }
  return { sales, invalid, truncated };
}

export function parseSalesJson(value: unknown): {
  sales: SaleInput[];
  invalid: number;
  truncated: number;
} {
  const rows = Array.isArray(value) ? value : [];
  const sales: SaleInput[] = [];
  let invalid = 0;
  for (const row of rows.slice(0, MAX_SALES_IMPORT_ROWS)) {
    const sale =
      row && typeof row === 'object' && !Array.isArray(row)
        ? toSale(row as Record<string, unknown>)
        : null;
    if (sale) sales.push(sale);
    else invalid++;
  }
  return {
    sales,
    invalid,
    truncated: Math.max(0, rows.length - MAX_SALES_IMPORT_ROWS),
  };
}

/** Dedupe within a batch and against already-known external ids (per source). */
export function dedupeSales(sales: SaleInput[], knownExternalIds: Set<string>) {
  const seen = new Set<string>();
  const fresh: SaleInput[] = [];
  let duplicates = 0;
  for (const sale of sales) {
    if (seen.has(sale.externalId) || knownExternalIds.has(sale.externalId)) {
      duplicates++;
      continue;
    }
    seen.add(sale.externalId);
    fresh.push(sale);
  }
  return { fresh, duplicates };
}

// ---- Automation rules (local actions only, by priority) ---------------------
export const automationRuleSchema = z
  .object({
    trigger: z.enum(['INTERACTION', 'CONTACT_CREATED', 'SALE', 'FORM_SUBMIT']),
    conditions: z
      .object({
        intent: z.enum(intents).optional(),
        stage: z.enum(crmStages).optional(),
        consent: z.enum(consentStatuses).optional(),
        keyword: text(120).optional(),
        minAmountCents: z.number().int().min(0).optional(),
      })
      .strict()
      .default({}),
    action: z
      .object({
        type: z.enum([
          'ASSIGN_OWNER',
          'SET_STAGE',
          'ADD_TAG',
          'FLAG_HUMAN',
          'ADD_NOTE',
          'REPLY_COMMENT',
          'CREATE_LEAD',
        ]),
        ownerId: text(100).optional(),
        stage: z.enum(crmStages).optional(),
        tag: text(60).optional(),
        note: text(500).optional(),
      })
      .strict(),
    stopOnMatch: z.boolean().default(true),
  })
  .strict()
  .superRefine((data, ctx) => {
    // An action without its required field was a silent no-op in the service
    // (audit D-14); reject at write time.
    if (data.action.type === 'REPLY_COMMENT' && (
      data.trigger !== 'INTERACTION' || !data.action.note?.trim() || data.conditions.consent !== 'GRANTED'
      || !['ELOGIO','AGENDAMENTO','PRECO'].includes(data.conditions.intent ?? '')
    )) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Resposta exige intenção de baixo risco, consentimento e texto aprovado.' });
    if (data.action.type === 'CREATE_LEAD' && (data.trigger !== 'INTERACTION' || !data.conditions.keyword?.trim())) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Defina a palavra-chave da interação.' });
    }
    const required = {
      ASSIGN_OWNER: 'ownerId',
      SET_STAGE: 'stage',
      ADD_TAG: 'tag',
      ADD_NOTE: 'note',
    } as const;
    const field = required[data.action.type as keyof typeof required];
    if (field && !data.action[field])
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['action', field],
        message: 'Ação ' + data.action.type + ' exige ' + field + '.',
      });
  });
export type AutomationRuleData = z.infer<typeof automationRuleSchema>;

export interface AutomationContext {
  trigger: AutomationRuleData['trigger'];
  intent?: Intent;
  stage?: CrmStage;
  consent?: ConsentStatus;
  content?: string;
  amountCents?: number;
}
export function evaluateAutomation(
  rules: {
    id: string;
    priority: number;
    enabled: boolean;
    data: AutomationRuleData;
  }[],
  ctx: AutomationContext,
) {
  const applied: { ruleId: string; action: AutomationRuleData['action'] }[] =
    [];
  const ordered = rules
    .filter((r) => r.enabled)
    .sort((a, b) => a.priority - b.priority);
  for (const rule of ordered) {
    const d = rule.data;
    if (d.trigger !== ctx.trigger) continue;
    const c = d.conditions;
    if (c.intent && c.intent !== ctx.intent) continue;
    if (c.stage && c.stage !== ctx.stage) continue;
    if (c.consent && c.consent !== ctx.consent) continue;
    if (
      c.keyword &&
      !normalize(ctx.content ?? '').includes(normalize(c.keyword))
    )
      continue;
    if (
      c.minAmountCents !== undefined &&
      (ctx.amountCents ?? -1) < c.minAmountCents
    )
      continue;
    applied.push({ ruleId: rule.id, action: d.action });
    if (d.stopOnMatch) break;
  }
  return applied;
}

// ---- Consolidated panel (missing data is null, never zero) ------------------
export interface SaleLike {
  status: string;
  amountCents: number;
  occurredAt: Date | string;
  contactId?: string | null;
  utm?: unknown;
}
/**
 * Per-source truncation flags (audit 2026-12-28, commerce H4): metrics over
 * a capped sample must never be presented as totals. The service computes
 * the panel from SQL aggregates (`consolidatedMetricsFromAggregates`, all
 * flags false); any sample-based caller must declare what was capped.
 */
export interface MetricsTruncation {
  contacts: boolean;
  interactions: boolean;
  sales: boolean;
  pageEvents: boolean;
  experiments: boolean;
}
export const noTruncation = (): MetricsTruncation => ({
  contacts: false,
  interactions: false,
  sales: false,
  pageEvents: false,
  experiments: false,
});

/** One identified buyer: paid-purchase count + first/last purchase dates. */
export interface BuyerSummary {
  purchases: number;
  firstAt: Date | string;
  lastAt: Date | string;
}
function buyerMetrics(summaries: BuyerSummary[]) {
  const buyers = summaries.length || null;
  if (!buyers) return { buyers, repeatRate: null, retentionByCohort: null };
  const repeat = summaries.filter((b) => b.purchases > 1).length;
  const cohorts = new Map<string, { buyers: number; retained: number }>();
  for (const buyer of summaries) {
    const cohort = new Date(buyer.firstAt).toISOString().slice(0, 7);
    const row = cohorts.get(cohort) ?? { buyers: 0, retained: 0 };
    row.buyers++;
    // Retained = bought again in a later month; first/last dates decide it.
    if (new Date(buyer.lastAt).toISOString().slice(0, 7) !== cohort)
      row.retained++;
    cohorts.set(cohort, row);
  }
  return {
    buyers,
    repeatRate: repeat / buyers,
    retentionByCohort: [...cohorts.entries()].sort().map(([cohort, row]) => ({
      cohort,
      ...row,
      rate: row.buyers ? row.retained / row.buyers : null,
    })),
  };
}

/** Exact SQL aggregates for one brand (repository `panelAggregates`). */
export interface PanelAggregates {
  contactsByStage: Record<string, number>;
  consented: number;
  interactionsByIntent: Record<string, number>;
  /** Empty record = no sales at all (revenue unknown, not zero). */
  salesByStatus: Record<string, { count: number; amountCents: number }>;
  buyers: BuyerSummary[];
  /** Null = brand has no sales page (views unknown, not zero). */
  pageEventsByKind: Record<string, number> | null;
  experiments: { total: number; running: number };
}
export function consolidatedMetricsFromAggregates(
  input: PanelAggregates & { costsCents: number | null },
) {
  const funnel = Object.fromEntries(
    crmStages.map((s) => [s, input.contactsByStage[s] ?? 0]),
  );
  const intentsCount = Object.fromEntries(
    intents.map((i) => [i, input.interactionsByIntent[i] ?? 0]),
  );
  const salesTotal = Object.values(input.salesByStatus).reduce(
    (sum, s) => sum + s.count,
    0,
  );
  const refundCents = salesTotal
    ? (input.salesByStatus.REFUNDED?.amountCents ?? 0)
    : null;
  const revenueCents = salesTotal
    ? (input.salesByStatus.PAID?.amountCents ?? 0) - (refundCents ?? 0)
    : null;
  const { buyers, repeatRate, retentionByCohort } = salesTotal
    ? buyerMetrics(input.buyers)
    : { buyers: null, repeatRate: null, retentionByCohort: null };
  const views = input.pageEventsByKind
    ? (input.pageEventsByKind.VIEW ?? 0)
    : null;
  const submits = input.pageEventsByKind
    ? (input.pageEventsByKind.SUBMIT ?? 0)
    : null;
  return {
    contacts: Object.values(input.contactsByStage).reduce(
      (sum, n) => sum + n,
      0,
    ),
    consented: input.consented,
    funnel,
    intents: intentsCount,
    revenueCents,
    refundCents,
    costsCents: input.costsCents,
    netCents:
      revenueCents === null || input.costsCents === null
        ? null
        : revenueCents - input.costsCents,
    buyers,
    repeatRate,
    retentionByCohort,
    pageViews: views,
    formSubmits: submits,
    formConversionRate: views && submits !== null ? submits / views : null,
    experiments: input.experiments,
    truncated: noTruncation(),
    unavailable: [
      ...(revenueCents === null ? ['receita'] : []),
      ...(input.costsCents === null ? ['custos'] : []),
      ...(repeatRate === null ? ['retencao'] : []),
      ...(views === null ? ['visitas'] : []),
    ],
  };
}

export function consolidatedMetrics(input: {
  contacts: { stage: string; consentStatus: string }[];
  interactions: { intent: string }[];
  sales: SaleLike[] | null;
  costsCents: number | null;
  pageEvents: PageEventLike[] | null;
  experiments: { status: string }[];
  truncated?: Partial<MetricsTruncation>;
}) {
  const funnel = Object.fromEntries(
    crmStages.map((s) => [
      s,
      input.contacts.filter((c) => c.stage === s).length,
    ]),
  );
  const intentsCount = Object.fromEntries(
    intents.map((i) => [
      i,
      input.interactions.filter((x) => x.intent === i).length,
    ]),
  );
  let revenueCents: number | null = null;
  let refundCents: number | null = null;
  let buyers: number | null = null;
  let repeatRate: number | null = null;
  let retentionByCohort:
    | {
        cohort: string;
        buyers: number;
        retained: number;
        rate: number | null;
      }[]
    | null = null;
  if (input.sales !== null && input.sales.length) {
    const paid = input.sales.filter((s) => s.status === 'PAID');
    const refunded = input.sales.filter((s) => s.status === 'REFUNDED');
    refundCents = refunded.reduce((sum, s) => sum + s.amountCents, 0);
    revenueCents =
      paid.reduce((sum, s) => sum + s.amountCents, 0) - refundCents;
    const byContact = new Map<string, Date[]>();
    for (const sale of paid) {
      if (!sale.contactId) continue;
      const list = byContact.get(sale.contactId) ?? [];
      list.push(new Date(sale.occurredAt));
      byContact.set(sale.contactId, list);
    }
    ({ buyers, repeatRate, retentionByCohort } = buyerMetrics(
      [...byContact.values()].map((dates) => {
        const sorted = [...dates].sort((a, b) => a.getTime() - b.getTime());
        return {
          purchases: sorted.length,
          firstAt: sorted[0],
          lastAt: sorted[sorted.length - 1],
        };
      }),
    ));
  }
  const countKind = (kind: string) =>
    input.pageEvents
      ?.filter((e) => e.kind === kind)
      .reduce((sum, e) => sum + (e.count ?? 1), 0) ?? null;
  const views = countKind('VIEW');
  const submits = countKind('SUBMIT');
  return {
    contacts: input.contacts.length,
    consented: input.contacts.filter((c) => c.consentStatus === 'GRANTED')
      .length,
    funnel,
    intents: intentsCount,
    revenueCents,
    refundCents,
    costsCents: input.costsCents,
    netCents:
      revenueCents === null || input.costsCents === null
        ? null
        : revenueCents - input.costsCents,
    buyers,
    repeatRate,
    retentionByCohort,
    pageViews: views,
    formSubmits: submits,
    formConversionRate: views && submits !== null ? submits / views : null,
    experiments: {
      total: input.experiments.length,
      running: input.experiments.filter((e) => e.status === 'RUNNING').length,
    },
    truncated: { ...noTruncation(), ...input.truncated },
    unavailable: [
      ...(revenueCents === null ? ['receita'] : []),
      ...(input.costsCents === null ? ['custos'] : []),
      ...(repeatRate === null ? ['retencao'] : []),
      ...(views === null ? ['visitas'] : []),
    ],
  };
}
