import { describe, expect, it, vi } from 'vitest';

// Injected types only; stub modules so the spec does not load the full
// brands/roles/prisma graph (same pattern as commerce.service.spec).
vi.mock('../database/prisma/prisma.service', () => ({
  PrismaService: class {},
}));
vi.mock('../brands/brands.service', () => ({ BrandsService: class {} }));
vi.mock('../database/prisma/roles/roles.service', () => ({
  RolesService: class {},
}));

import {
  ProductsService,
  buildScript,
  parseCsv,
  parsePriceCents,
  scoreVariant,
} from './products.service';

const matches = (row: any, where: any = {}) =>
  Object.entries(where).every(([key, value]: [string, any]) => {
    if (value && typeof value === 'object' && Array.isArray(value.in))
      return value.in.includes(row[key]);
    return row[key] === value;
  });

function delegate(rows: any[], prefix: string) {
  let seq = 0;
  return {
    rows,
    findMany: vi.fn(async ({ where, take }: any = {}) =>
      rows.filter((r) => matches(r, where)).slice(0, take ?? rows.length),
    ),
    findFirst: vi.fn(
      async ({ where }: any = {}) =>
        rows.find((r) => matches(r, where)) ?? null,
    ),
    count: vi.fn(
      async ({ where }: any = {}) =>
        rows.filter((r) => matches(r, where)).length,
    ),
    create: vi.fn(async ({ data }: any) => {
      const row = {
        id: `${prefix}${++seq}`,
        createdAt: new Date(),
        updatedAt: new Date(),
        ...data,
      };
      rows.push(row);
      return row;
    }),
    updateMany: vi.fn(async ({ where, data }: any) => {
      let count = 0;
      for (const row of rows)
        if (matches(row, where)) {
          Object.assign(row, data);
          count++;
        }
      return { count };
    }),
    deleteMany: vi.fn(async ({ where }: any) => {
      let count = 0;
      for (let i = rows.length - 1; i >= 0; i--)
        if (matches(rows[i], where)) {
          rows.splice(i, 1);
          count++;
        }
      return { count };
    }),
  };
}

function makeService(permissions = ['brands:read', 'brands:update']) {
  const db: any = {
    product: delegate([], 'prod'),
    productTemplate: delegate([], 'tpl'),
    productGeneration: delegate([], 'gen'),
    saleRecord: delegate([], 'sale'),
    post: delegate([], 'post'),
    trackedLink: delegate([], 'link'),
  };
  const brands: any = {
    getBrandStrict: vi.fn(async (org: string, id: string) => {
      if (id !== 'brand1') throw new Error('Marca não encontrada.');
      return { id, organizationId: org, enabled: true };
    }),
  };
  const roles: any = {
    getEffectivePermissions: vi.fn(async () => ({ permissions })),
  };
  return { service: new ProductsService(db, brands, roles), db, brands };
}

describe('parsePriceCents / parseCsv', () => {
  it('parses pt-BR and plain prices', () => {
    expect(parsePriceCents('R$ 1.299,90')).toBe(129990);
    expect(parsePriceCents('49,90')).toBe(4990);
    expect(parsePriceCents('49.90')).toBe(4990);
    expect(parsePriceCents('49')).toBe(4900);
    expect(parsePriceCents('abc')).toBeNull();
    expect(parsePriceCents('')).toBeNull();
  });

  it('parses semicolon CSV with quoted cells', () => {
    const { headers, rows } = parseCsv(
      'nome;descricao;preco\n"Caneca; azul";"diz ""oi""";29,90\n',
    );
    expect(headers).toEqual(['nome', 'descricao', 'preco']);
    expect(rows[0].cells).toEqual({
      nome: 'Caneca; azul',
      descricao: 'diz "oi"',
      preco: '29,90',
    });
    expect(rows[0].line).toBe(2);
  });
});

describe('ProductsService', () => {
  it('creates org-scoped product and rejects cross-org reads / no permission', async () => {
    const { service } = makeService();
    const product = await service.create('org1', 'user1', {
      name: 'Sérum facial',
      sku: 'SER-01',
      priceCents: 4990,
      brandId: 'brand1',
      photos: ['https://loja.exemplo/foto.jpg'],
      benefits: ['Hidrata'],
      tags: ['skincare'],
    });
    expect(product.organizationId).toBe('org1');
    await expect(service.get('org2', 'user1', product.id)).rejects.toThrow(
      'Produto não encontrado.',
    );
    const { service: readonly } = makeService(['brands:read']);
    await expect(
      readonly.create('org1', 'user1', { name: 'X' }),
    ).rejects.toThrow('Sem permissão');
  });

  it('imports CSV with upsert by SKU then name, reporting line errors', async () => {
    const { service, db } = makeService();
    const csv = [
      'nome;sku;preco;url;beneficios;tags',
      'Sérum;SER-01;49,90;https://loja.exemplo/serum;Hidrata|Ilumina;skincare|rosto',
      'Sem preço válido;BAD-01;abc;;',
      ';SEM-NOME;10,00;;',
    ].join('\n');
    const first = await service.importCsv('org1', 'user1', {
      csv,
      brandId: 'brand1',
    });
    expect(first.created).toBe(1);
    expect(first.errors.map((e) => e.line)).toEqual([3, 4]);
    const second = await service.importCsv('org1', 'user1', {
      csv: 'nome;sku;preco\nSérum novo nome;ser-01;59,90\nOutro;;10,00',
      brandId: 'brand1',
    });
    expect(second.updated).toBe(1);
    expect(second.created).toBe(1);
    expect(db.product.rows).toHaveLength(2);
    expect(db.product.rows[0].priceCents).toBe(5990);
  });

  it('generates variations per template with draft post stamped by variant', async () => {
    const { service, db } = makeService();
    const product = await service.create('org1', 'user1', {
      name: 'Sérum facial',
      sku: 'SER-01',
      priceCents: 4990,
      brandId: 'brand1',
      productUrl: 'https://loja.exemplo/serum',
      benefits: ['Hidrata em 7 dias'],
      tags: ['skincare'],
    });
    const template = await service.createTemplate('org1', 'user1', product.id, {
      name: 'Avatar oferta',
      scriptType: 'OFERTA',
      format: 'REELS',
      avatarProvider: 'heygen',
      avatarId: 'avatar-1',
      voiceProvider: 'elevenlabs',
      voiceId: 'voz-1',
    });
    const result = await service.generate('org1', 'user1', product.id, {
      countPerTemplate: 2,
      createDrafts: true,
    });
    expect(result.generations).toHaveLength(2);
    const [generation] = result.generations;
    expect(generation.templateId).toBe(template.id);
    expect(generation.output.trackedUrl).toContain(
      'utm_content=' + generation.variantKey,
    );
    expect(generation.output.script).toContain('Sérum facial');
    expect(generation.output.avatar.byok).toBe(true);
    expect(db.post.rows).toHaveLength(2);
    expect(db.post.rows[0].state).toBe('DRAFT');
    expect(db.post.rows[0].integrationId).toBeUndefined();
    const settings = JSON.parse(db.post.rows[0].settings);
    expect(settings.organicatProduct.variantKey).toBe(generation.variantKey);
    expect(generation.postId).toBe(db.post.rows[0].id);
    expect(db.trackedLink.rows).toHaveLength(2);
    expect(db.trackedLink.rows[0].slug).toBe(generation.variantKey);
    expect(db.trackedLink.rows[0].utmContent).toBe(generation.variantKey);
    expect(db.trackedLink.rows[0].postId).toBe(db.post.rows[0].id);
    expect(generation.output.shortUrl).toContain('/l/' + generation.variantKey);
  });

  it('attributes sales by utm_content, dedupes reimport and applies refund delta', async () => {
    const { service, db } = makeService();
    const product = await service.create('org1', 'user1', {
      name: 'Sérum',
      sku: 'SER-01',
      brandId: 'brand1',
    });
    const { generations } = await service.generate(
      'org1',
      'user1',
      product.id,
      {
        createDrafts: false,
      },
    );
    const variant = generations[0].variantKey;
    const csv = [
      'external_id;valor;utm_content;sku;status;data',
      `ped-1;49,90;${variant};SER-01;pago;2026-12-20`,
      'ped-2;49,90;;SER-01;pago;2026-12-20',
      'ped-3;10,00;;SKU-INEXISTENTE;pago;2026-12-20',
    ].join('\n');
    const report = await service.importSales('org1', 'user1', { csv });
    // ped-2 (SKU only, single generation) also lands on the variant.
    expect(report.attributedVariant).toBe(2);
    expect(report.unattributed).toBe(1);
    expect(db.saleRecord.rows).toHaveLength(2);
    let row = db.productGeneration.rows[0];
    expect(row.sales).toBe(2);
    expect(row.revenueCents).toBe(9980);

    const again = await service.importSales('org1', 'user1', { csv });
    expect(again.duplicates).toBe(2);
    expect(db.productGeneration.rows[0].sales).toBe(2);

    const refund = await service.importSales('org1', 'user1', {
      csv: `external_id;valor;utm_content;status\nped-1;49,90;${variant};estornado`,
    });
    expect(refund.attributedVariant).toBe(1);
    row = db.productGeneration.rows[0];
    expect(row.sales).toBe(1);
    expect(row.revenueCents).toBe(4990);
  });

  it('stats and ranking score clicks + sales*50 with honest recommendation', async () => {
    const { service, db } = makeService();
    const product = await service.create('org1', 'user1', {
      name: 'Sérum',
      brandId: 'brand1',
    });
    await service.generate('org1', 'user1', product.id, {
      countPerTemplate: 2,
      createDrafts: false,
    });
    Object.assign(db.productGeneration.rows[0], {
      clicks: 300,
      sales: 6,
      revenueCents: 29940,
    });
    Object.assign(db.productGeneration.rows[1], { clicks: 250, sales: 0 });
    const stats = await service.stats('org1', 'user1', product.id);
    expect(stats.totals.clicks).toBe(550);
    expect(stats.totals.conversionRate).toBeCloseTo(6 / 550);
    const ranking = await service.ranking('org1', 'user1', product.id);
    expect(ranking.best.score).toBe(scoreVariant(300, 6));
    expect(ranking.best.recommendation).toBe('ESCALAR');
    expect(ranking.ranking[1].recommendation).toBe('PAUSAR');
  });

  it('buildScript fills placeholders from a custom script template', () => {
    const built = buildScript({
      product: {
        name: 'Caneca',
        priceCents: 2990,
        benefits: ['Não vaza'],
        tags: [],
        photos: [],
      },
      template: {
        scriptType: 'TOUR',
        format: 'FEED',
        scriptTemplate: 'Conheça {{produto}} por {{preco}}: {{beneficio}}.',
        cta: 'Link na bio!',
      },
      angleIndex: 0,
      trackedUrl: null,
    });
    expect(built.script).toContain('Conheça Caneca por');
    expect(built.script).toContain('Não vaza');
    expect(built.cta).toBe('Link na bio!');
  });
});
