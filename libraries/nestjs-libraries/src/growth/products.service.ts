import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes, randomUUID } from 'crypto';
import { z } from 'zod';
import { PrismaService } from '../database/prisma/prisma.service';
import { BrandsService } from '../brands/brands.service';
import { RolesService } from '../database/prisma/roles/roles.service';

/**
 * Product models (Organicat growth): catalogo de produtos, modelos
 * (templates) de video por produto, geracao de variacoes com roteiro pronto
 * para avatar/voz BYOK, atribuicao de vendas e aprendizado do piloto.
 *
 * Prisma models Product / ProductTemplate / ProductGeneration are added by
 * the parent integration; until the client is regenerated every delegate is
 * reached through an any-cast, exactly like the privacy surface does for
 * consentRecord. SaleRecord already exists (brandId is required there, so a
 * product without brand still attributes to the generation and reports that
 * no SaleRecord could be written). TrackedLink is read defensively: when the
 * delegate/fields are absent, clicks fall back to ProductGeneration.clicks.
 *
 * Auth mirrors commerce.controller/service: plan gate + RBAC in the
 * controller (Sections.BRANDS, brands:read/update) and the same effective
 * permission check here, plus org scoping on every single query.
 */

export const SCRIPT_TYPES = [
  'OFERTA',
  'DEPOIMENTO',
  'UNBOXING',
  'ANTES_DEPOIS',
  'TOUR',
] as const;
export const PRODUCT_FORMATS = ['REELS', 'STORIES', 'FEED'] as const;
export const PRODUCT_STATUSES = ['ACTIVE', 'PAUSED', 'ARCHIVED'] as const;

const MAX_CSV_CHARS = 1_000_000;
const MAX_CSV_ROWS = 500;
const json = (data: unknown) => JSON.parse(JSON.stringify(data ?? null));

export const normalizeKey = (value: unknown) =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

export const slugify = (value: unknown, max = 48) =>
  normalizeKey(value)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/g, '') || 'produto';

/** pt-BR money: "R$ 1.299,90" | "49,90" | "49.90" | "49" -> centavos. */
export function parsePriceCents(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0
      ? Math.round(value * 100)
      : null;
  }
  const raw = String(value ?? '')
    .trim()
    .replace(/^R\$\s*/i, '')
    .replace(/\s/g, '');
  if (!raw) return null;
  let normalized: string;
  if (raw.includes(',')) {
    if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$/.test(raw))
      return null;
    normalized = raw.replace(/\./g, '').replace(',', '.');
  } else {
    if (!/^\d+(\.\d{1,2})?$/.test(raw)) return null;
    normalized = raw;
  }
  const cents = Math.round(Number(normalized) * 100);
  return Number.isSafeInteger(cents) && cents >= 0 ? cents : null;
}

const brl = (cents: number | null | undefined) =>
  cents === null || cents === undefined
    ? ''
    : (cents / 100).toLocaleString('pt-BR', {
        style: 'currency',
        currency: 'BRL',
      });

/**
 * Minimal RFC-4180-ish CSV reader: quoted cells, "" escapes, CRLF, BOM and
 * ';' or ',' delimiter (detected from the header line, pt-BR Excel uses ';').
 * Returns header-normalized row objects plus the 1-based source line.
 */
export function parseCsv(csv: string): {
  headers: string[];
  rows: { line: number; cells: Record<string, string> }[];
  truncated: number;
} {
  const text = String(csv ?? '').replace(/^﻿/, '');
  if (text.length > MAX_CSV_CHARS)
    throw new BadRequestException(
      'Arquivo CSV muito grande (limite de 1 MB de texto). Divida em partes.',
    );
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const delimiter = firstLine.includes(';') ? ';' : ',';
  const records: string[][] = [];
  let record: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) {
      record.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      record.push(cell);
      cell = '';
      if (record.some((c) => c.trim())) records.push(record);
      record = [];
    } else cell += ch;
  }
  record.push(cell);
  if (record.some((c) => c.trim())) records.push(record);
  if (!records.length) return { headers: [], rows: [], truncated: 0 };
  const headers = records[0].map((h) =>
    normalizeKey(h)
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, ''),
  );
  if (headers.length > 40)
    throw new BadRequestException('CSV com colunas demais (máximo 40).');
  const body = records.slice(1);
  const rows = body.slice(0, MAX_CSV_ROWS).map((cells, index) => {
    const out: Record<string, string> = {};
    headers.forEach((header, i) => {
      if (header) out[header] = (cells[i] ?? '').trim();
    });
    return { line: index + 2, cells: out };
  });
  return {
    headers,
    rows,
    truncated: Math.max(0, body.length - MAX_CSV_ROWS),
  };
}

const pick = (cells: Record<string, string>, aliases: string[]) => {
  for (const alias of aliases) {
    const value = cells[alias];
    if (value !== undefined && value !== '') return value;
  }
  return '';
};

const splitList = (value: unknown, maxItems: number, maxLen: number) => {
  const items = Array.isArray(value)
    ? value.map((v) => String(v ?? '').trim())
    : String(value ?? '')
        .split(/[|]/)
        .map((v) => v.trim());
  return [
    ...new Set(items.filter(Boolean).map((v) => v.slice(0, maxLen))),
  ].slice(0, maxItems);
};

const isHttpUrl = (value: string) => {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
};

const urlField = z
  .string()
  .trim()
  .max(1000)
  .refine((v) => !v || isHttpUrl(v), 'Informe uma URL http(s) válida.')
  .optional()
  .or(z.literal(''));

const productSchema = z
  .object({
    brandId: z.string().trim().max(100).nullable().optional(),
    name: z.string().trim().min(1, 'Informe o nome do produto.').max(200),
    sku: z.string().trim().max(80).optional().or(z.literal('')),
    description: z.string().trim().max(4000).optional().or(z.literal('')),
    priceCents: z.number().int().min(0).max(100_000_000).nullable().optional(),
    currency: z
      .string()
      .trim()
      .length(3)
      .transform((v) => v.toUpperCase())
      .default('BRL'),
    productUrl: urlField,
    photos: z
      .array(
        z
          .string()
          .trim()
          .max(1000)
          .refine(isHttpUrl, 'Foto precisa ser uma URL http(s).'),
      )
      .max(12)
      .default([]),
    benefits: z.array(z.string().trim().min(1).max(200)).max(20).default([]),
    tags: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
    status: z.enum(PRODUCT_STATUSES).default('ACTIVE'),
  })
  .strict();
// Update sem defaults: .partial() manteria defaults e apagaria campos.
const productUpdateSchema = z
  .object({
    brandId: z.string().trim().max(100).nullable().optional(),
    name: z.string().trim().min(1).max(200).optional(),
    sku: z.string().trim().max(80).nullable().optional().or(z.literal('')),
    description: z
      .string()
      .trim()
      .max(4000)
      .nullable()
      .optional()
      .or(z.literal('')),
    priceCents: z.number().int().min(0).max(100_000_000).nullable().optional(),
    currency: z
      .string()
      .trim()
      .length(3)
      .transform((v) => v.toUpperCase())
      .optional(),
    productUrl: urlField.nullable(),
    photos: z
      .array(
        z
          .string()
          .trim()
          .max(1000)
          .refine(isHttpUrl, 'Foto precisa ser uma URL http(s).'),
      )
      .max(12)
      .optional(),
    benefits: z.array(z.string().trim().min(1).max(200)).max(20).optional(),
    tags: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
    status: z.enum(PRODUCT_STATUSES).optional(),
  })
  .strict();

const templateSchema = z
  .object({
    name: z.string().trim().min(1, 'Informe o nome do modelo.').max(160),
    avatarProvider: z.string().trim().max(60).optional().or(z.literal('')),
    avatarId: z.string().trim().max(200).optional().or(z.literal('')),
    voiceProvider: z.string().trim().max(60).optional().or(z.literal('')),
    voiceId: z.string().trim().max(200).optional().or(z.literal('')),
    scriptType: z.enum(SCRIPT_TYPES).default('OFERTA'),
    format: z.enum(PRODUCT_FORMATS).default('REELS'),
    hook: z.string().trim().max(300).optional().or(z.literal('')),
    scriptTemplate: z.string().trim().max(6000).optional().or(z.literal('')),
    cta: z.string().trim().max(200).optional().or(z.literal('')),
    enabled: z.boolean().default(true),
  })
  .strict();
const templateUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(160).optional(),
    avatarProvider: z
      .string()
      .trim()
      .max(60)
      .nullable()
      .optional()
      .or(z.literal('')),
    avatarId: z
      .string()
      .trim()
      .max(200)
      .nullable()
      .optional()
      .or(z.literal('')),
    voiceProvider: z
      .string()
      .trim()
      .max(60)
      .nullable()
      .optional()
      .or(z.literal('')),
    voiceId: z.string().trim().max(200).nullable().optional().or(z.literal('')),
    scriptType: z.enum(SCRIPT_TYPES).optional(),
    format: z.enum(PRODUCT_FORMATS).optional(),
    hook: z.string().trim().max(300).nullable().optional().or(z.literal('')),
    scriptTemplate: z
      .string()
      .trim()
      .max(6000)
      .nullable()
      .optional()
      .or(z.literal('')),
    cta: z.string().trim().max(200).nullable().optional().or(z.literal('')),
    enabled: z.boolean().optional(),
  })
  .strict();

const generateSchema = z
  .object({
    templateIds: z.array(z.string().trim().min(1).max(100)).max(20).optional(),
    countPerTemplate: z.number().int().min(1).max(5).default(1),
    createDrafts: z.boolean().default(true),
  })
  .strict();

const csvImportSchema = z
  .object({
    csv: z
      .string()
      .min(1, 'Cole ou envie o conteúdo do CSV.')
      .max(MAX_CSV_CHARS),
    brandId: z.string().trim().max(100).nullable().optional(),
  })
  .strict();

const salesImportSchema = z
  .object({
    csv: z
      .string()
      .min(1, 'Cole ou envie o conteúdo do CSV de vendas.')
      .max(MAX_CSV_CHARS),
    source: z.string().trim().min(1).max(80).default('manual-csv'),
  })
  .strict();

type ProductRow = Record<string, any>;
type TemplateRow = Record<string, any>;
type GenerationRow = Record<string, any>;

const ANGLES = [
  { key: 'dor', label: 'Dor do cliente' },
  { key: 'beneficio', label: 'Benefício direto' },
  { key: 'prova', label: 'Prova / demonstração' },
  { key: 'curiosidade', label: 'Curiosidade' },
  { key: 'urgencia', label: 'Oferta / urgência' },
] as const;

/** Score transparente do piloto: 1 venda vale 50 cliques; receita desempata. */
export const scoreVariant = (clicks: number, sales: number) =>
  clicks + sales * 50;

export function buildTrackedProductUrl(
  productUrl: string | null | undefined,
  variantKey: string,
  product: { sku?: string | null; name?: string },
) {
  if (!productUrl || !isHttpUrl(productUrl)) return null;
  const url = new URL(productUrl);
  url.searchParams.set('utm_source', 'organicat');
  url.searchParams.set('utm_medium', 'social');
  url.searchParams.set(
    'utm_campaign',
    slugify(product.sku || product.name, 60),
  );
  url.searchParams.set('utm_content', variantKey);
  return url.toString();
}

/**
 * Roteiro pronto por tipo de modelo. Sem chamar IA nem gastar chave do
 * cliente: o texto sai dos dados do produto (benefícios, preço, CTA) e o
 * prompt acompanha para o estúdio/piloto gerar com o avatar/voz BYOK.
 * Placeholders aceitos no scriptTemplate: {{produto}} {{preco}}
 * {{beneficio}} {{beneficios}} {{cta}} {{link}} {{descricao}}.
 */
export function buildScript(input: {
  product: ProductRow;
  template: Partial<TemplateRow> | null;
  angleIndex: number;
  trackedUrl: string | null;
}) {
  const { product, template } = input;
  const angle = ANGLES[input.angleIndex % ANGLES.length];
  const benefits: string[] = Array.isArray(product.benefits)
    ? product.benefits.filter(Boolean)
    : [];
  const benefit =
    benefits[input.angleIndex % Math.max(1, benefits.length)] || '';
  const price = brl(product.priceCents);
  const cta =
    template?.cta ||
    (price
      ? `Garanta o seu por ${price} — link na bio.`
      : 'Garanta o seu — link na bio.');
  const fill = (text: string) =>
    text
      .replace(/\{\{\s*produto\s*\}\}/gi, product.name)
      .replace(/\{\{\s*preco\s*\}\}/gi, price || 'preço no link')
      .replace(/\{\{\s*beneficio\s*\}\}/gi, benefit)
      .replace(/\{\{\s*beneficios\s*\}\}/gi, benefits.join('; '))
      .replace(/\{\{\s*cta\s*\}\}/gi, cta)
      .replace(
        /\{\{\s*link\s*\}\}/gi,
        input.trackedUrl || product.productUrl || 'link na bio',
      )
      .replace(/\{\{\s*descricao\s*\}\}/gi, product.description || '');
  const hook =
    (template?.hook && fill(template.hook)) ||
    {
      dor: `Você ainda sofre com isso? Olha o que o ${product.name} resolve.`,
      beneficio: `${product.name}: ${benefit || 'o benefício que você procurava'}, sem complicação.`,
      prova: `Testei o ${product.name} e olha o resultado.`,
      curiosidade: `Ninguém te conta isso sobre o ${product.name}…`,
      urgencia: price
        ? `${product.name} por ${price}. Não sei até quando fica esse preço.`
        : `${product.name} com condição especial. Corre que acaba.`,
    }[angle.key];
  const scriptType = template?.scriptType || 'OFERTA';
  const benefitLines = benefits.length
    ? benefits.slice(0, 3).map((b) => `• ${b}`)
    : [product.description || 'Qualidade que você percebe no primeiro uso.'];
  const scenesByType: Record<string, { time: string; text: string }[]> = {
    OFERTA: [
      { time: '0–3s', text: hook },
      { time: '3–10s', text: benefitLines.join('\n') },
      {
        time: '10–20s',
        text: price
          ? `Tudo isso por ${price}.`
          : 'Confira a condição especial no link.',
      },
      { time: '20–30s', text: cta },
    ],
    DEPOIMENTO: [
      { time: '0–3s', text: hook },
      {
        time: '3–12s',
        text: `Eu tinha receio, mas o ${product.name} me surpreendeu: ${benefit || 'funcionou de verdade'}.`,
      },
      { time: '12–22s', text: benefitLines.join('\n') },
      { time: '22–30s', text: cta },
    ],
    UNBOXING: [
      { time: '0–3s', text: `Chegou! Abrindo o ${product.name} com vocês.` },
      { time: '3–12s', text: 'Olha a apresentação e o que vem na caixa.' },
      { time: '12–22s', text: benefitLines.join('\n') },
      { time: '22–30s', text: cta },
    ],
    ANTES_DEPOIS: [
      { time: '0–3s', text: 'Antes era assim…' },
      { time: '3–10s', text: `Depois do ${product.name}, olha a diferença.` },
      { time: '10–20s', text: benefitLines.join('\n') },
      { time: '20–30s', text: cta },
    ],
    TOUR: [
      { time: '0–3s', text: hook },
      { time: '3–15s', text: `Vem conhecer cada detalhe do ${product.name}.` },
      { time: '15–25s', text: benefitLines.join('\n') },
      { time: '25–30s', text: cta },
    ],
  };
  const scenes = scenesByType[scriptType] || scenesByType.OFERTA;
  const script = template?.scriptTemplate
    ? fill(template.scriptTemplate)
    : scenes.map((s) => `[${s.time}] ${s.text}`).join('\n');
  const tags: string[] = Array.isArray(product.tags) ? product.tags : [];
  const hashtags = [
    ...tags.map((t) => '#' + slugify(t, 40).replace(/-/g, '')),
    '#' + slugify(product.name, 40).replace(/-/g, ''),
  ]
    .filter((t) => t.length > 1)
    .slice(0, 8);
  const caption = [
    hook,
    benefits.length ? benefits.slice(0, 3).join(' • ') : '',
    price ? `Por ${price}.` : '',
    cta,
    input.trackedUrl || '',
    hashtags.join(' '),
  ]
    .filter(Boolean)
    .join('\n');
  const prompt = [
    `Vídeo vertical ${template?.format || 'REELS'} em pt-BR, avatar falando para a câmera, tom natural de criador de conteúdo.`,
    `Produto: ${product.name}${price ? ` (${price})` : ''}.`,
    benefit ? `Benefício em destaque: ${benefit}.` : '',
    `Roteiro falado:\n${script}`,
    Array.isArray(product.photos) && product.photos.length
      ? `Fotos de referência do produto: ${product.photos.join(' ')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
  return {
    angle: angle.key,
    angleLabel: angle.label,
    hook,
    cta,
    scenes,
    script,
    caption,
    hashtags,
    prompt,
  };
}

@Injectable()
export class ProductsService {
  constructor(
    private prisma: PrismaService,
    private brands: BrandsService,
    private roles: RolesService,
  ) {}

  private get db(): any {
    return this.prisma as any;
  }

  private parse<T>(schema: z.ZodType<T>, value: unknown): T {
    const result = schema.safeParse(value ?? {});
    if (!result.success)
      throw new BadRequestException({
        message: 'Confira os campos.',
        issues: result.error.issues.map((i) => ({
          path: i.path,
          message: i.message,
        })),
      });
    return result.data;
  }

  // Mesmo padrão do CommerceService.permission (brands:read/update/manage).
  private async permission(
    org: string,
    user: string,
    action: 'read' | 'update',
  ) {
    const effective = await this.roles.getEffectivePermissions(org, user);
    if (
      !effective?.permissions.some(
        (p: string) => p === 'brands:manage' || p === 'brands:' + action,
      )
    )
      throw new ForbiddenException('Sem permissão para esta ação.');
  }

  private async assertBrand(org: string, brandId?: string | null) {
    if (brandId) await this.brands.getBrandStrict(org, brandId);
  }

  private async productOr404(org: string, id: string): Promise<ProductRow> {
    const row = await this.db.product.findFirst({
      where: { id, organizationId: org },
    });
    if (!row) throw new NotFoundException('Produto não encontrado.');
    return row;
  }

  private async assertSkuFree(org: string, sku: string, exceptId?: string) {
    const rows: ProductRow[] = await this.db.product.findMany({
      where: { organizationId: org },
      take: 2000,
    });
    const clash = rows.find(
      (r) =>
        r.id !== exceptId && r.sku && normalizeKey(r.sku) === normalizeKey(sku),
    );
    if (clash)
      throw new BadRequestException(
        `Já existe um produto com o SKU "${sku}" (${clash.name}).`,
      );
  }

  private presentProduct(row: ProductRow, extra: Record<string, unknown> = {}) {
    return {
      ...row,
      photos: Array.isArray(row.photos) ? row.photos : [],
      benefits: Array.isArray(row.benefits) ? row.benefits : [],
      tags: Array.isArray(row.tags) ? row.tags : [],
      ...extra,
    };
  }

  async list(
    org: string,
    user: string,
    query: { brandId?: string; search?: string; status?: string } = {},
  ) {
    await this.permission(org, user, 'read');
    const status = PRODUCT_STATUSES.includes(query.status as any)
      ? query.status
      : undefined;
    const rows: ProductRow[] = await this.db.product.findMany({
      where: {
        organizationId: org,
        ...(query.brandId ? { brandId: query.brandId } : {}),
        ...(status ? { status } : {}),
      },
      orderBy: { updatedAt: 'desc' },
      take: 200,
    });
    const search = normalizeKey(query.search);
    const filtered = search
      ? rows.filter(
          (r) =>
            normalizeKey(r.name).includes(search) ||
            normalizeKey(r.sku).includes(search),
        )
      : rows;
    const ids = filtered.map((r) => r.id);
    const [templates, generations] = ids.length
      ? await Promise.all([
          this.db.productTemplate.findMany({
            where: { organizationId: org, productId: { in: ids } },
            orderBy: { createdAt: 'asc' },
          }),
          this.db.productGeneration.findMany({
            where: { organizationId: org, productId: { in: ids } },
            orderBy: { createdAt: 'desc' },
            take: 2000,
          }),
        ])
      : [[], []];
    return filtered.map((row) => {
      const own = generations.filter(
        (g: GenerationRow) => g.productId === row.id,
      );
      return this.presentProduct(row, {
        templates: templates.filter((t: TemplateRow) => t.productId === row.id),
        generationCount: own.length,
        totals: {
          clicks: own.reduce(
            (s: number, g: GenerationRow) => s + (g.clicks || 0),
            0,
          ),
          sales: own.reduce(
            (s: number, g: GenerationRow) => s + (g.sales || 0),
            0,
          ),
          revenueCents: own.reduce(
            (s: number, g: GenerationRow) => s + (g.revenueCents || 0),
            0,
          ),
        },
      });
    });
  }

  async get(org: string, user: string, id: string) {
    await this.permission(org, user, 'read');
    const row = await this.productOr404(org, id);
    const [templates, generations] = await Promise.all([
      this.db.productTemplate.findMany({
        where: { organizationId: org, productId: id },
        orderBy: { createdAt: 'asc' },
      }),
      this.db.productGeneration.findMany({
        where: { organizationId: org, productId: id },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
    ]);
    return this.presentProduct(row, { templates, generations });
  }

  async create(org: string, user: string, body: unknown) {
    await this.permission(org, user, 'update');
    const data = this.parse(productSchema, body);
    await this.assertBrand(org, data.brandId);
    if (data.sku) await this.assertSkuFree(org, data.sku);
    const row = await this.db.product.create({
      data: {
        organizationId: org,
        brandId: data.brandId || null,
        name: data.name,
        sku: data.sku || null,
        description: data.description || null,
        priceCents: data.priceCents ?? null,
        currency: data.currency || 'BRL',
        productUrl: data.productUrl || null,
        photos: json(data.photos),
        benefits: json(data.benefits),
        tags: json(data.tags),
        status: data.status,
        data: json({ source: 'manual' }),
      },
    });
    return this.presentProduct(row, { templates: [], generationCount: 0 });
  }

  async update(org: string, user: string, id: string, body: unknown) {
    await this.permission(org, user, 'update');
    await this.productOr404(org, id);
    const data = this.parse(productUpdateSchema, body);
    if (data.brandId) await this.assertBrand(org, data.brandId);
    if (data.sku) await this.assertSkuFree(org, data.sku, id);
    const patch: Record<string, unknown> = {};
    for (const key of [
      'brandId',
      'name',
      'sku',
      'description',
      'priceCents',
      'currency',
      'productUrl',
      'status',
    ] as const) {
      if (data[key] !== undefined)
        patch[key] = data[key] === '' ? null : data[key];
    }
    for (const key of ['photos', 'benefits', 'tags'] as const) {
      if (data[key] !== undefined) patch[key] = json(data[key]);
    }
    // updateMany com organizationId: nunca atualiza produto de outra org.
    const result = await this.db.product.updateMany({
      where: { id, organizationId: org },
      data: patch,
    });
    if (!result.count) throw new NotFoundException('Produto não encontrado.');
    return this.get(org, user, id);
  }

  async remove(org: string, user: string, id: string) {
    await this.permission(org, user, 'update');
    await this.productOr404(org, id);
    const generations = await this.db.productGeneration.count({
      where: { organizationId: org, productId: id },
    });
    if (generations > 0) {
      // Histórico de vendas/cliques não se apaga: arquiva.
      await this.db.product.updateMany({
        where: { id, organizationId: org },
        data: { status: 'ARCHIVED' },
      });
      return {
        archived: true,
        deleted: false,
        message:
          'Produto com variações geradas foi arquivado para preservar o histórico de cliques e vendas.',
      };
    }
    await this.db.productTemplate.deleteMany({
      where: { organizationId: org, productId: id },
    });
    const result = await this.db.product.deleteMany({
      where: { id, organizationId: org },
    });
    return { archived: false, deleted: result.count > 0 };
  }

  /**
   * Importação CSV de produtos: upsert por SKU (sem diferenciar maiúsculas)
   * ou, sem SKU, pelo nome normalizado — sempre dentro da organização.
   * Erros por linha voltam no relatório; linhas válidas são importadas.
   */
  async importCsv(org: string, user: string, body: unknown) {
    await this.permission(org, user, 'update');
    const input = this.parse(csvImportSchema, body);
    if (input.brandId) await this.assertBrand(org, input.brandId);
    const { headers, rows, truncated } = parseCsv(input.csv);
    if (!headers.some((h) => ['nome', 'name', 'produto', 'titulo'].includes(h)))
      throw new BadRequestException(
        'CSV sem coluna de nome. Use o modelo: nome;sku;descricao;preco;url;fotos;beneficios;tags.',
      );
    const existing: ProductRow[] = await this.db.product.findMany({
      where: { organizationId: org },
      take: 2000,
    });
    const bySku = new Map(
      existing.filter((p) => p.sku).map((p) => [normalizeKey(p.sku), p]),
    );
    const byName = new Map(existing.map((p) => [normalizeKey(p.name), p]));
    const brandCache = new Map<string, boolean>();
    const errors: { line: number; message: string }[] = [];
    let created = 0;
    let updated = 0;
    for (const { line, cells } of rows) {
      try {
        const name = pick(cells, ['nome', 'name', 'produto', 'titulo']);
        if (!name) throw new Error('Nome vazio.');
        const sku =
          pick(cells, ['sku', 'codigo', 'code', 'referencia']) || null;
        const priceRaw = pick(cells, ['preco', 'price', 'valor']);
        const priceCentsRaw = pick(cells, [
          'preco_centavos',
          'pricecents',
          'price_cents',
        ]);
        let priceCents: number | null = null;
        if (priceCentsRaw) {
          if (!/^\d+$/.test(priceCentsRaw))
            throw new Error(`preco_centavos inválido: "${priceCentsRaw}".`);
          priceCents = Number(priceCentsRaw);
        } else if (priceRaw) {
          priceCents = parsePriceCents(priceRaw);
          if (priceCents === null)
            throw new Error(`Preço inválido: "${priceRaw}". Use ex.: 49,90.`);
        }
        const productUrl =
          pick(cells, ['url', 'link', 'producturl', 'product_url', 'pagina']) ||
          null;
        if (productUrl && !isHttpUrl(productUrl))
          throw new Error(`URL inválida: "${productUrl}".`);
        const photos = splitList(
          pick(cells, ['fotos', 'photos', 'imagens', 'images', 'foto']),
          12,
          1000,
        );
        const badPhoto = photos.find((p) => !isHttpUrl(p));
        if (badPhoto) throw new Error(`Foto inválida: "${badPhoto}".`);
        const statusRaw = normalizeKey(pick(cells, ['status']));
        const status = ['pausado', 'paused'].includes(statusRaw)
          ? 'PAUSED'
          : ['arquivado', 'archived'].includes(statusRaw)
            ? 'ARCHIVED'
            : 'ACTIVE';
        const rowBrandId =
          pick(cells, ['brandid', 'brand_id', 'marca_id']) ||
          input.brandId ||
          null;
        if (rowBrandId && !brandCache.has(rowBrandId)) {
          await this.assertBrand(org, rowBrandId);
          brandCache.set(rowBrandId, true);
        }
        const data = {
          brandId: rowBrandId,
          name: name.slice(0, 200),
          sku,
          description:
            pick(cells, ['descricao', 'description', 'desc']).slice(0, 4000) ||
            null,
          priceCents,
          currency: (pick(cells, ['moeda', 'currency']) || 'BRL')
            .toUpperCase()
            .slice(0, 3),
          productUrl,
          photos: json(photos),
          benefits: json(
            splitList(
              pick(cells, ['beneficios', 'benefits', 'beneficio']),
              20,
              200,
            ),
          ),
          tags: json(splitList(pick(cells, ['tags', 'etiquetas']), 30, 60)),
          status,
        };
        const match =
          (sku && bySku.get(normalizeKey(sku))) ||
          byName.get(normalizeKey(name));
        if (match) {
          await this.db.product.updateMany({
            where: { id: match.id, organizationId: org },
            data,
          });
          Object.assign(match, data);
          updated++;
        } else {
          const row = await this.db.product.create({
            data: {
              organizationId: org,
              ...data,
              data: json({ source: 'csv-import' }),
            },
          });
          if (sku) bySku.set(normalizeKey(sku), row);
          byName.set(normalizeKey(name), row);
          created++;
        }
      } catch (e) {
        errors.push({
          line,
          message: e instanceof Error ? e.message : 'Linha inválida.',
        });
      }
    }
    return {
      created,
      updated,
      errors,
      total: rows.length,
      truncated,
      message: `${created} criado(s), ${updated} atualizado(s), ${errors.length} erro(s).`,
    };
  }

  // ---- Modelos (templates) por produto -----------------------------------

  async createTemplate(
    org: string,
    user: string,
    productId: string,
    body: unknown,
  ) {
    await this.permission(org, user, 'update');
    await this.productOr404(org, productId);
    const data = this.parse(templateSchema, body);
    return this.db.productTemplate.create({
      data: {
        organizationId: org,
        productId,
        name: data.name,
        avatarProvider: data.avatarProvider || null,
        avatarId: data.avatarId || null,
        voiceProvider: data.voiceProvider || null,
        voiceId: data.voiceId || null,
        scriptType: data.scriptType,
        format: data.format,
        hook: data.hook || null,
        scriptTemplate: data.scriptTemplate || null,
        cta: data.cta || null,
        enabled: data.enabled,
        data: json({ byok: true }),
      },
    });
  }

  async updateTemplate(
    org: string,
    user: string,
    productId: string,
    templateId: string,
    body: unknown,
  ) {
    await this.permission(org, user, 'update');
    await this.productOr404(org, productId);
    const data = this.parse(templateUpdateSchema, body);
    const patch: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(data)) {
      if (value !== undefined) patch[key] = value === '' ? null : value;
    }
    const result = await this.db.productTemplate.updateMany({
      where: { id: templateId, organizationId: org, productId },
      data: patch,
    });
    if (!result.count) throw new NotFoundException('Modelo não encontrado.');
    return this.db.productTemplate.findFirst({
      where: { id: templateId, organizationId: org, productId },
    });
  }

  async removeTemplate(
    org: string,
    user: string,
    productId: string,
    templateId: string,
  ) {
    await this.permission(org, user, 'update');
    await this.productOr404(org, productId);
    const generations = await this.db.productGeneration.count({
      where: { organizationId: org, productId, templateId },
    });
    if (generations > 0) {
      // Preserva atribuição histórica: desativa em vez de apagar.
      await this.db.productTemplate.updateMany({
        where: { id: templateId, organizationId: org, productId },
        data: { enabled: false },
      });
      return {
        disabled: true,
        deleted: false,
        message:
          'Modelo com variações geradas foi desativado para preservar o histórico.',
      };
    }
    const result = await this.db.productTemplate.deleteMany({
      where: { id: templateId, organizationId: org, productId },
    });
    if (!result.count) throw new NotFoundException('Modelo não encontrado.');
    return { disabled: false, deleted: true };
  }

  // ---- Geração de variações ----------------------------------------------

  /**
   * Gera variações (roteiro + legenda + prompt) por modelo ativo e, se
   * pedido, cria um Post em rascunho (state DRAFT, sem canal) carimbado em
   * settings.organicatProduct. Não chama avatar/voz: BYOK facilitado — o
   * output traz provedor/id escolhidos e o passo a passo do estúdio/piloto,
   * sem inventar vídeo gerado.
   */
  async generate(org: string, user: string, productId: string, body: unknown) {
    await this.permission(org, user, 'update');
    const product = await this.productOr404(org, productId);
    if (product.status === 'ARCHIVED')
      throw new BadRequestException(
        'Produto arquivado. Reative o produto para gerar variações.',
      );
    const input = this.parse(generateSchema, body);
    const allTemplates: TemplateRow[] = await this.db.productTemplate.findMany({
      where: { organizationId: org, productId },
      orderBy: { createdAt: 'asc' },
    });
    let selected = allTemplates.filter((t) => t.enabled);
    let skippedDisabled = 0;
    if (input.templateIds?.length) {
      const wanted = new Set(input.templateIds);
      const found = allTemplates.filter((t) => wanted.has(t.id));
      if (found.length !== wanted.size)
        throw new BadRequestException(
          'Um dos modelos selecionados não pertence a este produto.',
        );
      skippedDisabled = found.filter((t) => !t.enabled).length;
      selected = found.filter((t) => t.enabled);
      if (!selected.length)
        throw new BadRequestException(
          'Os modelos selecionados estão desativados. Ative um modelo para gerar.',
        );
    }
    // Sem modelo cadastrado: variação padrão OFERTA/REELS (templateId null),
    // para a primeira geração não travar em cadastro.
    const plan: (TemplateRow | null)[] = selected.length ? selected : [null];
    const generations: GenerationRow[] = [];
    for (const template of plan) {
      for (let i = 0; i < input.countPerTemplate; i++) {
        const variantKey = [
          slugify(product.sku || product.name, 32),
          slugify(template?.name || template?.scriptType || 'oferta', 24),
          randomBytes(3).toString('hex'),
        ]
          .join('-')
          .slice(0, 120);
        const trackedUrl = buildTrackedProductUrl(
          product.productUrl,
          variantKey,
          product,
        );
        const built = buildScript({
          product,
          template,
          angleIndex: i,
          trackedUrl,
        });
        const output: Record<string, unknown> = {
          script: built.script,
          scenes: built.scenes,
          caption: built.caption,
          hashtags: built.hashtags,
          hook: built.hook,
          cta: built.cta,
          angle: built.angle,
          angleLabel: built.angleLabel,
          scriptType: template?.scriptType || 'OFERTA',
          format: template?.format || 'REELS',
          trackedUrl,
          utmContent: variantKey,
          photos: Array.isArray(product.photos) ? product.photos : [],
          avatar: {
            provider: template?.avatarProvider || null,
            avatarId: template?.avatarId || null,
            byok: true,
            note: template?.avatarProvider
              ? 'Use sua chave conectada deste provedor no estúdio; nada foi cobrado aqui.'
              : 'Escolha um avatar com sua chave (BYOK) no estúdio ou no piloto.',
          },
          voice: {
            provider: template?.voiceProvider || null,
            voiceId: template?.voiceId || null,
            byok: true,
            note: template?.voiceProvider
              ? 'Use sua chave conectada deste provedor no estúdio; nada foi cobrado aqui.'
              : 'Escolha uma voz com sua chave (BYOK) no estúdio ou no piloto.',
          },
          nextSteps: [
            'Abra o estúdio/piloto e gere o vídeo do avatar com o roteiro pronto (sua chave BYOK).',
            'Publique usando a legenda e o link rastreado (utm_content=' +
              variantKey +
              ') para a venda voltar atribuída a esta variação.',
            'Importe as vendas em CSV aqui em Produtos para o piloto aprender qual variação vende.',
          ],
          draftPostId: null,
        };
        const generation = await this.db.productGeneration.create({
          data: {
            organizationId: org,
            productId,
            templateId: template?.id || null,
            postId: null,
            variantKey,
            status: 'READY',
            prompt: built.prompt,
            output: json(output),
            clicks: 0,
            sales: 0,
            revenueCents: 0,
          },
        });
        // Link rastreado curto (/l/<variantKey>): o redirect do
        // TrackedLink conta o clique e aplica as UTMs no destino.
        if (trackedUrl && this.db.trackedLink?.create) {
          try {
            const link = await this.db.trackedLink.create({
              data: {
                organizationId: org,
                brandId: product.brandId || null,
                slug: variantKey,
                targetUrl: product.productUrl,
                title: product.name,
                productId,
                templateId: template?.id || null,
                variantKey,
                utmSource: 'organicat',
                utmMedium: 'social',
                utmCampaign: slugify(product.sku || product.name, 60),
                utmContent: variantKey,
                enabled: true,
                clickCount: 0,
                createdById: user,
                data: json({ generationId: generation.id, source: 'products' }),
              },
            });
            const base = (
              process.env.TRACKED_LINK_BASE_URL ||
              process.env.FRONTEND_URL ||
              'https://organicat.local'
            ).replace(/\/+$/, '');
            output.trackedLinkId = link.id;
            output.trackedLinkSlug = link.slug;
            output.shortUrl = `${base}/l/${link.slug}`;
            output.caption = built.caption.replace(
              trackedUrl,
              output.shortUrl as string,
            );
            await this.db.productGeneration.updateMany({
              where: { id: generation.id, organizationId: org },
              data: { output: json(output) },
            });
            generation.output = output;
          } catch {
            // Sem link curto a variação segue com a URL UTM completa.
            output.shortUrl = null;
          }
        }
        if (input.createDrafts) {
          try {
            // Post DRAFT sem canal (integrationId null): nunca publica
            // sozinho; fotos externas ficam no output, não viram mídia do
            // post (mídia do post exige arquivo próprio da biblioteca).
            const post = await this.db.post.create({
              data: {
                organizationId: org,
                brandId: product.brandId || null,
                state: 'DRAFT',
                group: randomUUID(),
                title:
                  `${product.name} — ${template?.name || 'Oferta'} (${built.angleLabel})`.slice(
                    0,
                    200,
                  ),
                description: `Variação ${variantKey} gerada em Produtos. Gere o vídeo no estúdio/piloto (BYOK) e escolha o canal antes de agendar.`,
                content: String(output.caption || built.caption),
                image: '[]',
                settings: JSON.stringify({
                  organicatProduct: {
                    productId,
                    templateId: template?.id || null,
                    generationId: generation.id,
                    variantKey,
                    scriptType: template?.scriptType || 'OFERTA',
                    format: template?.format || 'REELS',
                    trackedUrl,
                  },
                }),
                creationMethod: 'WEB',
                createdById: user,
              },
            });
            output.draftPostId = post.id;
            await this.db.productGeneration.updateMany({
              where: { id: generation.id, organizationId: org },
              data: { postId: post.id, output: json(output) },
            });
            generation.postId = post.id;
            generation.output = output;
            if (output.trackedLinkId && this.db.trackedLink?.updateMany) {
              await this.db.trackedLink
                .updateMany({
                  where: { id: output.trackedLinkId, organizationId: org },
                  data: { postId: post.id },
                })
                .catch(() => undefined);
            }
          } catch (e) {
            // Variação continua válida com roteiro pronto; o erro vai no
            // output em vez de derrubar a geração inteira.
            output.draftError =
              'Não foi possível criar o rascunho no calendário; use o roteiro e a legenda desta variação.';
            await this.db.productGeneration
              .updateMany({
                where: { id: generation.id, organizationId: org },
                data: { output: json(output) },
              })
              .catch(() => undefined);
            generation.output = output;
          }
        }
        generations.push(generation);
      }
    }
    return {
      generations,
      skippedDisabled,
      usedDefaultTemplate: !selected.length,
      message: `${generations.length} variação(ões) gerada(s) com roteiro pronto. Gere o vídeo no estúdio/piloto com sua chave (BYOK).`,
    };
  }

  async generations(org: string, user: string, productId: string) {
    await this.permission(org, user, 'read');
    await this.productOr404(org, productId);
    return this.db.productGeneration.findMany({
      where: { organizationId: org, productId },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  // ---- Atribuição de vendas ----------------------------------------------

  /**
   * Importa vendas em CSV e atribui: utm_content/variantKey -> variação;
   * senão SKU/produto -> produto (e à variação só quando há exatamente uma,
   * para não poluir o aprendizado do piloto com chute). SaleRecord é
   * upsertado pela chave única org+marca+origem+externalId; reimportar a
   * mesma venda não conta duas vezes, e mudança para estorno ajusta o delta.
   * Colunas: external_id|pedido, valor|preco|total (ou valor_centavos),
   * utm_content|variant_key|variante, sku, produto_id, status, data.
   */
  async importSales(org: string, user: string, body: unknown) {
    await this.permission(org, user, 'update');
    const input = this.parse(salesImportSchema, body);
    const source = slugify(input.source, 80);
    const { rows, truncated } = parseCsv(input.csv);
    if (!rows.length)
      throw new BadRequestException(
        'CSV de vendas vazio. Use o modelo: external_id;valor;utm_content;sku;status;data.',
      );
    const [products, generations]: [ProductRow[], GenerationRow[]] =
      await Promise.all([
        this.db.product.findMany({
          where: { organizationId: org },
          take: 2000,
        }),
        this.db.productGeneration.findMany({
          where: { organizationId: org },
          orderBy: { createdAt: 'desc' },
          take: 5000,
        }),
      ]);
    const productById = new Map(products.map((p) => [p.id, p]));
    const productBySku = new Map(
      products.filter((p) => p.sku).map((p) => [normalizeKey(p.sku), p]),
    );
    const generationByVariant = new Map(
      generations.map((g) => [normalizeKey(g.variantKey), g]),
    );
    const errors: { line: number; message: string }[] = [];
    let attributedVariant = 0;
    let attributedProduct = 0;
    let unattributed = 0;
    let duplicates = 0;
    let saleRecords = 0;
    let saleRecordSkippedNoBrand = 0;
    for (const { line, cells } of rows) {
      try {
        const externalId =
          pick(cells, [
            'external_id',
            'externalid',
            'pedido',
            'id',
            'order_id',
            'transacao',
          ]) || `linha-${line}-${randomBytes(4).toString('hex')}`;
        const centsRaw = pick(cells, [
          'valor_centavos',
          'amountcents',
          'amount_cents',
          'preco_centavos',
        ]);
        const amountRaw = pick(cells, [
          'valor',
          'amount',
          'preco',
          'total',
          'price',
        ]);
        let amountCents: number | null = null;
        if (centsRaw) {
          if (!/^-?\d+$/.test(centsRaw))
            throw new Error(`valor_centavos inválido: "${centsRaw}".`);
          amountCents = Math.abs(Number(centsRaw));
        } else if (amountRaw) {
          amountCents = parsePriceCents(amountRaw.replace(/^-/, ''));
        }
        if (amountCents === null)
          throw new Error('Valor da venda ausente ou inválido (ex.: 49,90).');
        const statusRaw = normalizeKey(pick(cells, ['status', 'situacao']));
        const refunded = [
          'refunded',
          'estornado',
          'estorno',
          'cancelado',
          'cancelled',
          'canceled',
          'chargeback',
          'reembolsado',
        ].includes(statusRaw);
        const status = refunded ? 'REFUNDED' : 'PAID';
        const dateRaw = pick(cells, [
          'data',
          'occurred_at',
          'occurredat',
          'date',
          'criado_em',
        ]);
        let occurredAt = new Date();
        if (dateRaw) {
          const parsed = new Date(
            /^\d{2}\/\d{2}\/\d{4}/.test(dateRaw)
              ? dateRaw.replace(/^(\d{2})\/(\d{2})\/(\d{4})/, '$3-$2-$1')
              : dateRaw,
          );
          if (Number.isNaN(parsed.getTime()))
            throw new Error(`Data inválida: "${dateRaw}".`);
          occurredAt = parsed;
        }
        const variantKey = pick(cells, [
          'utm_content',
          'variant_key',
          'variantkey',
          'variante',
          'utmcontent',
        ]);
        const sku = pick(cells, ['sku', 'codigo']);
        const productId = pick(cells, [
          'produto_id',
          'product_id',
          'productid',
        ]);
        let generation: GenerationRow | null =
          (variantKey && generationByVariant.get(normalizeKey(variantKey))) ||
          null;
        let product: ProductRow | null = generation
          ? productById.get(generation.productId) || null
          : (productId && productById.get(productId)) ||
            (sku && productBySku.get(normalizeKey(sku))) ||
            null;
        if (!generation && product) {
          const own = generations.filter((g) => g.productId === product!.id);
          if (own.length === 1) generation = own[0];
        }
        if (!product && !generation) {
          unattributed++;
          errors.push({
            line,
            message:
              'Venda sem correspondência: informe utm_content da variação ou SKU de um produto cadastrado.',
          });
          continue;
        }
        const brandId = product?.brandId || null;
        // Delta contra o SaleRecord já conhecido (reimportação/estorno).
        // Contribuicao liquida do registro: pago soma, estornado soma zero.
        // Assim pago->estorno tira exatamente 1 venda/receita, e um estorno
        // sem venda anterior nao deixa o contador negativo.
        let deltaSales = refunded ? 0 : 1;
        let deltaRevenue = refunded ? 0 : amountCents;
        let existing: any = null;
        if (brandId) {
          existing = await this.db.saleRecord.findFirst({
            where: { organizationId: org, brandId, source, externalId },
          });
        }
        if (existing) {
          const prevRefunded = existing.status === 'REFUNDED';
          const prevGenerationId =
            existing.data?.attributedGenerationId || null;
          if (
            prevRefunded === refunded &&
            existing.amountCents === amountCents &&
            prevGenerationId === (generation?.id || null)
          ) {
            duplicates++;
            continue;
          }
          // Desfaz a atribuição anterior antes de aplicar a nova.
          if (prevGenerationId && prevGenerationId !== generation?.id) {
            await this.adjustGeneration(org, prevGenerationId, {
              sales: prevRefunded ? 0 : -1,
              revenueCents: prevRefunded ? 0 : -existing.amountCents,
            });
          } else if (prevGenerationId) {
            deltaSales -= prevRefunded ? 0 : 1;
            deltaRevenue -= prevRefunded ? 0 : existing.amountCents;
          }
        }
        if (generation && (deltaSales !== 0 || deltaRevenue !== 0)) {
          await this.adjustGeneration(org, generation.id, {
            sales: deltaSales,
            revenueCents: deltaRevenue,
          });
        }
        if (brandId) {
          const data = {
            status,
            amountCents,
            utm: json({
              source: pick(cells, ['utm_source']) || 'organicat',
              medium: pick(cells, ['utm_medium']) || 'social',
              campaign: pick(cells, ['utm_campaign']) || '',
              content: variantKey || generation?.variantKey || '',
            }),
            data: json({
              import: 'products-sales-csv',
              productId: product?.id || generation?.productId || null,
              sku: sku || product?.sku || null,
              attributedGenerationId: generation?.id || null,
              attributedVariantKey: generation?.variantKey || null,
              attributedToVariant: !!generation,
            }),
            occurredAt,
          };
          if (existing) {
            await this.db.saleRecord.updateMany({
              where: { id: existing.id, organizationId: org, brandId },
              data,
            });
          } else {
            await this.db.saleRecord.create({
              data: {
                organizationId: org,
                brandId,
                source,
                externalId,
                ...data,
              },
            });
          }
          saleRecords++;
        } else {
          // SaleRecord exige marca; sem marca a atribuição fica só na
          // variação e o relatório avisa (nada é inventado).
          saleRecordSkippedNoBrand++;
        }
        if (generation) attributedVariant++;
        else attributedProduct++;
      } catch (e) {
        errors.push({
          line,
          message: e instanceof Error ? e.message : 'Linha inválida.',
        });
      }
    }
    return {
      attributedVariant,
      attributedProduct,
      unattributed,
      duplicates,
      saleRecords,
      saleRecordSkippedNoBrand,
      errors,
      total: rows.length,
      truncated,
      message: `${attributedVariant} venda(s) atribuída(s) a variações, ${attributedProduct} só ao produto, ${duplicates} duplicada(s), ${errors.length} erro(s).`,
    };
  }

  private async adjustGeneration(
    org: string,
    generationId: string,
    delta: { sales: number; revenueCents: number },
  ) {
    const row = await this.db.productGeneration.findFirst({
      where: { id: generationId, organizationId: org },
      select: { sales: true, revenueCents: true },
    });
    if (!row) return;
    await this.db.productGeneration.updateMany({
      where: { id: generationId, organizationId: org },
      data: {
        sales: Math.max(0, (row.sales || 0) + delta.sales),
        revenueCents: Math.max(0, (row.revenueCents || 0) + delta.revenueCents),
      },
    });
  }

  // ---- Estatísticas e aprendizado do piloto -------------------------------

  /**
   * Cliques do TrackedLink quando o delegate existe. max() com
   * generation.clicks (e não soma) porque os dois podem espelhar o mesmo
   * clique; somar contaria em dobro.
   */
  private async trackedClicks(org: string, productIds: string[]) {
    const clicks = new Map<string, number>();
    const delegate = this.db.trackedLink;
    if (!delegate?.findMany || !productIds.length) return clicks;
    let rows: any[] = [];
    try {
      rows = await delegate.findMany({
        where: { organizationId: org, productId: { in: productIds } },
        take: 5000,
      });
    } catch {
      try {
        rows = await delegate.findMany({
          where: { productId: { in: productIds } },
          take: 5000,
        });
      } catch {
        return clicks;
      }
    }
    for (const row of rows) {
      if (row.organizationId && row.organizationId !== org) continue;
      const key = normalizeKey(row.variantKey);
      if (!key) continue;
      clicks.set(
        key,
        (clicks.get(key) || 0) + (row.clickCount || row.clicks || 0),
      );
    }
    return clicks;
  }

  private variantStats(
    generation: GenerationRow,
    tracked: Map<string, number>,
  ) {
    const clicks = Math.max(
      generation.clicks || 0,
      tracked.get(normalizeKey(generation.variantKey)) || 0,
    );
    const sales = generation.sales || 0;
    const revenueCents = generation.revenueCents || 0;
    return {
      generationId: generation.id,
      productId: generation.productId,
      templateId: generation.templateId || null,
      variantKey: generation.variantKey,
      status: generation.status,
      postId: generation.postId || null,
      clicks,
      sales,
      revenueCents,
      conversionRate: clicks > 0 ? sales / clicks : null,
      averageTicketCents: sales > 0 ? Math.round(revenueCents / sales) : null,
      score: scoreVariant(clicks, sales),
      createdAt: generation.createdAt,
    };
  }

  async stats(org: string, user: string, productId?: string) {
    await this.permission(org, user, 'read');
    if (productId) await this.productOr404(org, productId);
    const products: ProductRow[] = await this.db.product.findMany({
      where: { organizationId: org, ...(productId ? { id: productId } : {}) },
      orderBy: { name: 'asc' },
      take: 200,
    });
    const ids = products.map((p) => p.id);
    const [templates, generations, tracked] = ids.length
      ? await Promise.all([
          this.db.productTemplate.findMany({
            where: { organizationId: org, productId: { in: ids } },
          }),
          this.db.productGeneration.findMany({
            where: { organizationId: org, productId: { in: ids } },
            orderBy: { createdAt: 'desc' },
            take: 5000,
          }),
          this.trackedClicks(org, ids),
        ])
      : [[], [], new Map<string, number>()];
    const variants = generations.map((g: GenerationRow) =>
      this.variantStats(g, tracked),
    );
    const aggregate = (rows: typeof variants) => {
      const clicks = rows.reduce((s, r) => s + r.clicks, 0);
      const sales = rows.reduce((s, r) => s + r.sales, 0);
      const revenueCents = rows.reduce((s, r) => s + r.revenueCents, 0);
      return {
        variants: rows.length,
        clicks,
        sales,
        revenueCents,
        conversionRate: clicks > 0 ? sales / clicks : null,
        averageTicketCents: sales > 0 ? Math.round(revenueCents / sales) : null,
      };
    };
    return {
      totals: aggregate(variants),
      products: products.map((product) => ({
        productId: product.id,
        name: product.name,
        sku: product.sku || null,
        ...aggregate(variants.filter((v) => v.productId === product.id)),
      })),
      templates: templates.map((template: TemplateRow) => ({
        templateId: template.id,
        productId: template.productId,
        name: template.name,
        scriptType: template.scriptType,
        format: template.format,
        enabled: template.enabled,
        ...aggregate(variants.filter((v) => v.templateId === template.id)),
      })),
      variants: [...variants].sort((a, b) => b.score - a.score),
      note: 'Cliques usam o maior valor entre a variação e o link rastreado (sem contar em dobro). Vendas só por SKU, sem variação identificada, não entram nas variações.',
    };
  }

  /** Ranking para o piloto aprender: escalar / testar mais / pausar. */
  async ranking(org: string, user: string, productId?: string) {
    const stats = await this.stats(org, user, productId);
    const ranked = stats.variants.map((variant, index) => {
      const recommendation =
        variant.sales >= 3 && (variant.conversionRate ?? 0) >= 0.01
          ? 'ESCALAR'
          : variant.clicks >= 200 && variant.sales === 0
            ? 'PAUSAR'
            : 'TESTAR_MAIS';
      return {
        rank: index + 1,
        ...variant,
        recommendation,
        reason:
          recommendation === 'ESCALAR'
            ? 'Vende com conversão saudável: gere mais variações neste ângulo/modelo.'
            : recommendation === 'PAUSAR'
              ? 'Muitos cliques sem venda: revise oferta, preço ou página antes de insistir.'
              : variant.clicks < 100
                ? 'Amostra pequena (menos de 100 cliques): ainda não dá para concluir.'
                : 'Sinal inicial: continue testando antes de escalar ou pausar.',
      };
    });
    return {
      formula: 'score = cliques + vendas × 50 (receita desempata na leitura)',
      ranking: ranked,
      best: ranked[0] || null,
      note: stats.note,
    };
  }
}
