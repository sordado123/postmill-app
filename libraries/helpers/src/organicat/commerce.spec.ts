import { describe, expect, it } from 'vitest';
import {
  assignVariant,
  buildTrackedUrl,
  canContact,
  canTransitionStage,
  classifyIntent,
  consolidatedMetrics,
  consolidatedMetricsFromAggregates,
  dedupeSales,
  evaluateAutomation,
  experimentResults,
  isHttpsUrl,
  parseSalesCsv,
  parseSalesJson,
  parseStoredSalesPage,
  parseUtm,
  personalizationSchema,
  salesPageSchema,
  slugify,
  automationRuleSchema,
  defaultPersonalization,
  sanitizeCsvCell,
} from './commerce';

describe('classifyIntent (F8-01)', () => {
  it('routes complaints to a human even when they mention refunds/prices', () => {
    const result = classifyIntent(
      'Quero reembolso, o produto chegou quebrado e foi caro',
      { permitted: true, consent: 'GRANTED' },
    );
    expect(result.intent).toBe('RECLAMACAO');
    expect(result.route).toBe('HUMAN');
    expect(result.autoReplyAllowed).toBe(false);
  });
  it('classifies price and allows auto-reply only with permission + consent', () => {
    expect(
      classifyIntent('Quanto custa? Tem desconto?', {
        permitted: true,
        consent: 'GRANTED',
      }).autoReplyAllowed,
    ).toBe(true);
    expect(
      classifyIntent('Quanto custa?', { permitted: true, consent: 'REVOKED' })
        .autoReplyAllowed,
    ).toBe(false);
    expect(
      classifyIntent('Quanto custa?', { permitted: false, consent: 'GRANTED' })
        .autoReplyAllowed,
    ).toBe(false);
  });
  it('classifies purchase, scheduling, support, praise, spam and other', () => {
    const opts = { permitted: true, consent: 'UNKNOWN' as const };
    expect(classifyIntent('Quero comprar, manda o link', opts).intent).toBe(
      'COMPRA',
    );
    expect(classifyIntent('Posso agendar para amanhã?', opts).intent).toBe(
      'AGENDAMENTO',
    );
    expect(classifyIntent('Não consigo entrar, dá erro', opts).intent).toBe(
      'SUPORTE',
    );
    expect(classifyIntent('Adorei, parabéns!', opts).intent).toBe('ELOGIO');
    expect(
      classifyIntent('Ganhe dinheiro com bitcoin gratis', opts).route,
    ).toBe('IGNORE');
    expect(classifyIntent('Bom dia', opts).intent).toBe('OUTRO');
  });
});

describe('CRM rules (F8-02)', () => {
  it('enforces stage flow and consent', () => {
    expect(canTransitionStage('NOVO', 'QUALIFICADO')).toBe(true);
    expect(canTransitionStage('NOVO', 'CLIENTE')).toBe(false);
    expect(canTransitionStage('PERDIDO', 'NOVO')).toBe(true);
    expect(canContact('GRANTED')).toBe(true);
    expect(canContact('REVOKED')).toBe(false);
    expect(canContact('UNKNOWN')).toBe(false);
  });
});

describe('UTM/QR and slug (F8-03)', () => {
  it('builds tracked URLs and parses UTM back', () => {
    const url = buildTrackedUrl('https://loja.exemplo/p/abc', {
      source: 'instagram',
      medium: 'reels',
      campaign: 'lancamento',
    });
    expect(url).toContain('utm_source=instagram');
    expect(
      parseUtm({ utm_source: 'instagram', utm_campaign: 'lancamento' }),
    ).toEqual({ source: 'instagram', campaign: 'lancamento' });
    expect(() => buildTrackedUrl('javascript:alert(1)')).toThrow();
    expect(slugify('Página de Vendas!')).toBe('pagina-de-vendas');
  });
});

describe('A/B experiments (F8-03)', () => {
  const variants = [
    { key: 'a', label: 'A', weight: 50, headline: 'A' },
    { key: 'b', label: 'B', weight: 50, headline: 'B' },
  ];
  it('assigns deterministically and respects weights roughly', () => {
    expect(assignVariant('exp1', 'visitor-1', variants)).toBe(
      assignVariant('exp1', 'visitor-1', variants),
    );
    const counts = { a: 0, b: 0 } as Record<string, number>;
    for (let i = 0; i < 1000; i++)
      counts[assignVariant('exp1', 'v' + i, variants)]++;
    expect(counts.a).toBeGreaterThan(350);
    expect(counts.b).toBeGreaterThan(350);
  });
  it('reports null rates/winner without enough data, never zero-filled', () => {
    const empty = experimentResults(variants, []);
    expect(empty.variants[0].rate).toBeNull();
    expect(empty.winner).toBeNull();
    expect(empty.enoughData).toBe(false);
    const events = [
      ...Array.from({ length: 100 }, () => ({ kind: 'VIEW', variant: 'a' })),
      ...Array.from({ length: 10 }, () => ({ kind: 'SUBMIT', variant: 'a' })),
      ...Array.from({ length: 100 }, () => ({ kind: 'VIEW', variant: 'b' })),
      ...Array.from({ length: 20 }, () => ({ kind: 'SUBMIT', variant: 'b' })),
    ];
    const results = experimentResults(variants, events);
    expect(results.winner).toBe('b');
    expect(results.upliftVsControl[1]).toBeCloseTo(1);
  });
});

describe('sales import (F8-04)', () => {
  it('parses CSV in reais, semicolons and refunds', () => {
    const { sales, invalid } = parseSalesCsv(
      'externalId;amount;status;occurredAt;email;utm_source\np1;149,90;PAID;2026-12-01;a@exemplo.com;instagram\np2;10,00;REFUNDED;2026-12-02;;\n;5,00;PAID;;',
    );
    expect(invalid).toBe(1);
    expect(sales[0]).toMatchObject({
      externalId: 'p1',
      amountCents: 14990,
      status: 'PAID',
      utm: { source: 'instagram' },
    });
    expect(sales[1].status).toBe('REFUNDED');
  });
  it('parses JSON and dedupes batch + known ids', () => {
    const { sales } = parseSalesJson([
      { id: 'x1', amountCents: 5000, status: 'PAID', occurredAt: '2026-12-01' },
      { id: 'x1', amountCents: 5000, status: 'PAID', occurredAt: '2026-12-01' },
      { id: 'x2', amount: 20, status: 'PAID', occurredAt: '2026-12-01' },
      { nope: true },
    ]);
    const { fresh, duplicates } = dedupeSales(sales, new Set(['x2']));
    expect(fresh.map((s) => s.externalId)).toEqual(['x1']);
    expect(duplicates).toBe(2);
  });
});

describe('automation priority (F8-04)', () => {
  const rule = (
    id: string,
    priority: number,
    intent: string,
    type: string,
    stopOnMatch = true,
  ) => ({
    id,
    priority,
    enabled: true,
    data: {
      trigger: 'INTERACTION' as const,
      conditions: { intent: intent as never },
      action: { type: type as never },
      stopOnMatch,
    },
  });
  it('applies lowest priority number first and stops on match', () => {
    const applied = evaluateAutomation(
      [
        rule('low', 50, 'COMPRA', 'ADD_TAG'),
        rule('high', 10, 'COMPRA', 'SET_STAGE'),
      ],
      { trigger: 'INTERACTION', intent: 'COMPRA' },
    );
    expect(applied.map((a) => a.ruleId)).toEqual(['high']);
  });
  it('continues when stopOnMatch is false and skips disabled/other triggers', () => {
    const applied = evaluateAutomation(
      [
        rule('a', 10, 'COMPRA', 'ADD_TAG', false),
        rule('b', 20, 'COMPRA', 'FLAG_HUMAN'),
        { ...rule('c', 5, 'COMPRA', 'ADD_TAG'), enabled: false },
      ],
      { trigger: 'INTERACTION', intent: 'COMPRA' },
    );
    expect(applied.map((a) => a.ruleId)).toEqual(['a', 'b']);
    expect(
      evaluateAutomation([rule('a', 10, 'COMPRA', 'ADD_TAG')], {
        trigger: 'SALE',
      }),
    ).toEqual([]);
  });
});

describe('consolidated panel (F8-05)', () => {
  it('missing revenue/costs/retention are null, not zero', () => {
    const panel = consolidatedMetrics({
      contacts: [{ stage: 'NOVO', consentStatus: 'GRANTED' }],
      interactions: [{ intent: 'COMPRA' }],
      sales: null,
      costsCents: null,
      pageEvents: null,
      experiments: [],
    });
    expect(panel.revenueCents).toBeNull();
    expect(panel.costsCents).toBeNull();
    expect(panel.netCents).toBeNull();
    expect(panel.repeatRate).toBeNull();
    expect(panel.unavailable).toContain('receita');
    expect(panel.funnel.NOVO).toBe(1);
  });
  it('computes revenue minus refunds, net, repeat rate and cohorts', () => {
    const panel = consolidatedMetrics({
      contacts: [],
      interactions: [],
      sales: [
        {
          status: 'PAID',
          amountCents: 10000,
          occurredAt: '2026-11-05',
          contactId: 'c1',
        },
        {
          status: 'PAID',
          amountCents: 5000,
          occurredAt: '2026-12-05',
          contactId: 'c1',
        },
        {
          status: 'PAID',
          amountCents: 20000,
          occurredAt: '2026-12-10',
          contactId: 'c2',
        },
        {
          status: 'REFUNDED',
          amountCents: 3000,
          occurredAt: '2026-12-11',
          contactId: 'c2',
        },
        {
          status: 'PENDING',
          amountCents: 99900,
          occurredAt: '2026-12-12',
          contactId: null,
        },
      ],
      costsCents: 2000,
      pageEvents: [{ kind: 'VIEW' }, { kind: 'VIEW' }, { kind: 'SUBMIT' }],
      experiments: [{ status: 'RUNNING' }, { status: 'DONE' }],
    });
    expect(panel.revenueCents).toBe(32000);
    expect(panel.refundCents).toBe(3000);
    expect(panel.netCents).toBe(30000);
    expect(panel.buyers).toBe(2);
    expect(panel.repeatRate).toBe(0.5);
    expect(panel.retentionByCohort).toEqual([
      { cohort: '2026-11', buyers: 1, retained: 1, rate: 1 },
      { cohort: '2026-12', buyers: 1, retained: 0, rate: 0 },
    ]);
    expect(panel.formConversionRate).toBe(0.5);
    expect(panel.experiments).toEqual({ total: 2, running: 1 });
  });
});

describe('personalization (F8-06)', () => {
  it('validates colors and HTTPS logo', () => {
    expect(
      personalizationSchema.parse({ displayName: 'Loja' }).primaryColor,
    ).toBe('#111827');
    expect(() =>
      personalizationSchema.parse({ displayName: 'Loja', primaryColor: 'red' }),
    ).toThrow();
    expect(() =>
      personalizationSchema.parse({
        displayName: 'Loja',
        logoUrl: 'http://exemplo.com/logo.png',
      }),
    ).toThrow();
  });
});

describe('catalog URL allowlist (commerce M1: stored click-XSS)', () => {
  const page = (url: string) => ({
    title: 'Loja',
    catalog: [{ id: 'p1', name: 'Produto', priceCents: 100, url }],
  });
  it('accepts only https URLs in the catalog', () => {
    expect(
      salesPageSchema.parse(page('https://loja.exemplo/produto')).catalog[0]
        .url,
    ).toBe('https://loja.exemplo/produto');
    expect(salesPageSchema.parse(page('')).catalog[0].url).toBe('');
    for (const bad of [
      'javascript:alert(1)',
      'javascript://%0aalert(1)',
      'JaVaScRiPt:alert(1)',
      'java\tscript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'http://loja.exemplo/produto',
      '//loja.exemplo/produto',
      'https:javascript:alert(1)',
      'vbscript:msgbox(1)',
    ]) {
      expect(isHttpsUrl(bad), bad).toBe(false);
      expect(() => salesPageSchema.parse(page(bad)), bad).toThrow();
    }
  });
  it('strips non-https catalog URLs from pages stored before the allowlist', () => {
    const stored = parseStoredSalesPage({
      title: 'Loja',
      catalog: [
        { id: 'a', name: 'A', priceCents: null, url: 'javascript:alert(1)' },
        { id: 'b', name: 'B', priceCents: null, url: 'https://loja.exemplo/b' },
      ],
    });
    expect(stored.catalog.map((i) => i.url)).toEqual([
      '',
      'https://loja.exemplo/b',
    ]);
  });
});

describe('metrics truncation + exact aggregates (commerce H4)', () => {
  it('sample-based metrics declare truncation instead of posing as totals', () => {
    const panel = consolidatedMetrics({
      contacts: [{ stage: 'NOVO', consentStatus: 'UNKNOWN' }],
      interactions: [],
      sales: [],
      costsCents: null,
      pageEvents: [],
      experiments: [],
      truncated: { contacts: true, sales: true },
    });
    expect(panel.truncated).toEqual({
      contacts: true,
      interactions: false,
      sales: true,
      pageEvents: false,
      experiments: false,
    });
  });
  it('aggregate metrics are exact totals with no truncation', () => {
    const panel = consolidatedMetricsFromAggregates({
      contactsByStage: { NOVO: 600, CLIENTE: 50 },
      consented: 400,
      interactionsByIntent: { COMPRA: 700 },
      salesByStatus: {
        PAID: { count: 3000, amountCents: 900000 },
        REFUNDED: { count: 10, amountCents: 30000 },
        PENDING: { count: 5, amountCents: 99900 },
      },
      buyers: [
        { purchases: 2, firstAt: '2026-11-05', lastAt: '2026-12-05' },
        { purchases: 1, firstAt: '2026-12-10', lastAt: '2026-12-10' },
      ],
      costsCents: 2000,
      pageEventsByKind: { VIEW: 6000, SUBMIT: 300 },
      experiments: { total: 120, running: 3 },
    });
    expect(panel.contacts).toBe(650);
    expect(panel.funnel.NOVO).toBe(600);
    expect(panel.intents.COMPRA).toBe(700);
    expect(panel.revenueCents).toBe(870000);
    expect(panel.refundCents).toBe(30000);
    expect(panel.netCents).toBe(868000);
    expect(panel.buyers).toBe(2);
    expect(panel.repeatRate).toBe(0.5);
    expect(panel.retentionByCohort).toEqual([
      { cohort: '2026-11', buyers: 1, retained: 1, rate: 1 },
      { cohort: '2026-12', buyers: 1, retained: 0, rate: 0 },
    ]);
    expect(panel.pageViews).toBe(6000);
    expect(panel.formConversionRate).toBe(0.05);
    expect(panel.experiments).toEqual({ total: 120, running: 3 });
    expect(Object.values(panel.truncated).some(Boolean)).toBe(false);
  });
  it('no sales / no pages stay null (unknown), never zero', () => {
    const panel = consolidatedMetricsFromAggregates({
      contactsByStage: {},
      consented: 0,
      interactionsByIntent: {},
      salesByStatus: {},
      buyers: [],
      costsCents: null,
      pageEventsByKind: null,
      experiments: { total: 0, running: 0 },
    });
    expect(panel.revenueCents).toBeNull();
    expect(panel.buyers).toBeNull();
    expect(panel.pageViews).toBeNull();
    expect(panel.unavailable).toContain('receita');
  });
  it('experiment results accept SQL counts and flag truncated samples', () => {
    const variants = [
      { key: 'a', label: 'A', weight: 50, headline: 'A' },
      { key: 'b', label: 'B', weight: 50, headline: 'B' },
    ];
    const results = experimentResults(variants, [
      { kind: 'VIEW', variant: 'a', count: 100 },
      { kind: 'SUBMIT', variant: 'a', count: 10 },
      { kind: 'VIEW', variant: 'b', count: 100 },
      { kind: 'SUBMIT', variant: 'b', count: 20 },
    ]);
    expect(results.winner).toBe('b');
    expect(results.truncated).toBe(false);
    expect(
      experimentResults(variants, [], 30, { truncated: true }).truncated,
    ).toBe(true);
  });
});

describe('audit mediums commerce M2-M5', () => {
  it('M4: UTM normalizes case/spaces and drops only the invalid field', () => {
    expect(
      parseUtm({
        utm_source: 'Instagram',
        utm_campaign: 'Black Friday',
        utm_medium: 'Reels',
      }),
    ).toEqual({
      source: 'instagram',
      campaign: 'black-friday',
      medium: 'reels',
    });
    expect(parseUtm({ utm_source: '!!!', utm_medium: 'cpc' })).toEqual({
      medium: 'cpc',
    });
  });
  it('M2/M3: import rejects bad status/date/amount/email instead of coercing', () => {
    const { sales, invalid } = parseSalesJson([
      {
        id: 'ok',
        amountCents: 100,
        status: 'PAID',
        occurredAt: '2026-12-01',
        email: 'a@exemplo.com',
      },
      {
        id: 's1',
        amountCents: 100,
        status: 'WHATEVER',
        occurredAt: '2026-12-01',
      },
      { id: 's2', amountCents: 100, status: 'PAID', occurredAt: 'not-a-date' },
      { id: 's3', amountCents: 100, status: 'PAID' },
      {
        id: 's4',
        amountCents: 999999999,
        status: 'PAID',
        occurredAt: '2026-12-01',
      },
      {
        id: 's5',
        amountCents: 100,
        status: 'PAID',
        occurredAt: '2026-12-01',
        email: 'not-an-email',
      },
      { id: 's6', amountCents: 100, status: 'PAID', occurredAt: '2999-01-01' },
    ]);
    expect(sales.map((x) => x.externalId)).toEqual(['ok']);
    expect(invalid).toBe(6);
  });
  it('M2: CSV header cap and truncated rows are reported, not silent', () => {
    const headers = Array.from({ length: 40 }, (_, i) => 'h' + i).join(',');
    expect(parseSalesCsv(headers + '\n' + 'x,'.repeat(39) + 'x').sales).toEqual(
      [],
    );
    const many =
      'externalId,amount,status,occurredAt\n' +
      Array.from({ length: 5005 }, (_, i) => `p${i},1.00,PAID,2026-12-01`).join(
        '\n',
      );
    const parsed = parseSalesCsv(many);
    expect(parsed.sales.length).toBe(5000);
    expect(parsed.truncated).toBe(5);
  });
  it('M5: conversion rate never exceeds 100%', () => {
    const variants = [
      { key: 'a', label: 'A', weight: 50, headline: 'A' },
      { key: 'b', label: 'B', weight: 50, headline: 'B' },
    ];
    const results = experimentResults(variants, [
      { kind: 'VIEW', variant: 'a', count: 10 },
      { kind: 'SUBMIT', variant: 'a', count: 25 },
    ]);
    expect(results.variants[0].rate).toBe(1);
  });
});

describe('audit D-14 helper edges', () => {
  const opts = { permitted: true, consent: 'GRANTED' as const };
  it('keyword matching uses word boundaries (pixel is not pix)', () => {
    expect(classifyIntent('Meu pixel não está marcando', opts).intent).not.toBe(
      'COMPRA',
    );
    expect(classifyIntent('Aceita pix?', opts).intent).toBe('COMPRA');
    expect(classifyIntent('Valores da empresa', opts).intent).toBe('OUTRO');
  });
  it('negated commercial intent does not route to sales or auto-reply', () => {
    const result = classifyIntent('Não quero comprar, obrigado', opts);
    expect(result.intent).not.toBe('COMPRA');
    expect(result.route).not.toBe('SALES');
    expect(result.autoReplyAllowed).toBe(false);
    expect(classifyIntent('Quero comprar', opts).intent).toBe('COMPRA');
  });
  it('assignVariant fails loudly on empty/zero-weight variants', () => {
    expect(() => assignVariant('e', 'v', [])).toThrow();
    expect(() =>
      assignVariant('e', 'v', [
        { key: 'a', label: 'A', weight: 0, headline: '' },
      ]),
    ).toThrow();
  });
  it('experimentResults flags conversions above views', () => {
    const variants = [
      { key: 'a', label: 'A', weight: 50, headline: 'A' },
      { key: 'b', label: 'B', weight: 50, headline: 'B' },
    ];
    const results = experimentResults(variants, [
      { kind: 'VIEW', variant: 'a', count: 10 },
      { kind: 'SUBMIT', variant: 'a', count: 12 },
    ]);
    expect(results.variants[0].rate).toBe(1);
    expect(results.variants[0].conversionsExceedViews).toBe(true);
    expect(results.variants[1].conversionsExceedViews).toBe(false);
  });
  it('automation actions require their field', () => {
    expect(() =>
      automationRuleSchema.parse({
        trigger: 'INTERACTION',
        action: { type: 'SET_STAGE' },
      }),
    ).toThrow();
    expect(() =>
      automationRuleSchema.parse({
        trigger: 'INTERACTION',
        action: { type: 'ASSIGN_OWNER' },
      }),
    ).toThrow();
    expect(
      automationRuleSchema.parse({
        trigger: 'INTERACTION',
        action: { type: 'SET_STAGE', stage: 'QUALIFICADO' },
      }).action.stage,
    ).toBe('QUALIFICADO');
    expect(
      automationRuleSchema.parse({
        trigger: 'INTERACTION',
        action: { type: 'FLAG_HUMAN' },
      }).action.type,
    ).toBe('FLAG_HUMAN');
  });
});

describe('audit lows commerce L5-L7', () => {
  it('L7: duplicate catalog ids / form-field keys are rejected', () => {
    expect(() =>
      salesPageSchema.parse({
        title: 'Loja',
        catalog: [
          { id: 'a', name: 'A', priceCents: 100 },
          { id: 'a', name: 'B', priceCents: 200 },
        ],
      }),
    ).toThrow(/Produto repetido/);
    expect(() =>
      salesPageSchema.parse({
        title: 'Loja',
        formFields: [
          { key: 'email', label: 'E-mail', type: 'email' },
          { key: 'email', label: 'Outro', type: 'text' },
        ],
      }),
    ).toThrow(/Campo de formulário repetido/);
  });
  it('L7: long brand name truncates instead of throwing; corrupt stored page degrades', () => {
    expect(defaultPersonalization('x'.repeat(200)).displayName).toHaveLength(
      120,
    );
    expect(parseStoredSalesPage({ title: 42, catalog: 'nope' }).title).toBe(
      'Página',
    );
    expect(parseStoredSalesPage(null).catalog).toEqual([]);
  });
  it('L6: CSV cells starting with formula characters are neutralized', () => {
    expect(sanitizeCsvCell('=2+5')).toBe("'=2+5");
    expect(sanitizeCsvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(sanitizeCsvCell('-cmd')).toBe("'-cmd");
    expect(sanitizeCsvCell('pedido-1')).toBe('pedido-1');
    expect(sanitizeCsvCell(null)).toBe('');
  });
});
