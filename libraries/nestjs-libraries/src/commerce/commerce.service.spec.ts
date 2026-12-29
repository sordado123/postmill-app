import { describe, expect, it, vi } from 'vitest';

// The service only uses these as injected types; stub the modules so the
// spec does not load the full brands/roles/prisma graph.
vi.mock('../brands/brands.service', () => ({ BrandsService: class {} }));
vi.mock('../database/prisma/roles/roles.service', () => ({
  RolesService: class {},
}));
vi.mock('../database/prisma/commerce/commerce.repository', () => ({
  CommerceRepository: class {},
}));
vi.mock('../database/prisma/notifications/notification.service', () => ({
  NotificationService: class {},
}));

import { CommerceService } from './commerce.service';

// Regression suite for audit 2026-12-28 top-10 items 6-7:
//  6. consent poisoning + tracking before consent (commerce H1/H3)
//  7. org-wide costs leaking into brand panel / agency client portal (H2)

const page = {
  id: 'page1',
  organizationId: 'org1',
  brandId: 'brandA',
  slug: 'loja',
  title: 'Loja',
  data: {
    title: 'Loja',
    headline: 'Headline padrão',
    formFields: [
      { key: 'nome', label: 'Nome', type: 'text', required: true },
      { key: 'email', label: 'E-mail', type: 'email', required: true },
    ],
  },
};
const experiment = {
  id: 'exp1',
  data: {
    variants: [
      { key: 'a', label: 'A', weight: 50, headline: 'Headline A' },
      { key: 'b', label: 'B', weight: 50, headline: 'Headline B' },
    ],
  },
};

function makeService(overrides: Record<string, any> = {}) {
  const repo: any = {
    publishedPageById: vi.fn(async () => page),
    personalization: vi.fn(async () => null),
    runningExperimentForPage: vi.fn(async () => experiment),
    contactByIdentity: vi.fn(async () => null),
    contact: vi.fn(async () => ({ id: 'contact1', stage: 'NOVO', tags: [] })),
    createContact: vi.fn(async (data: any) => ({
      id: 'contact1',
      stage: 'NOVO',
      ...data,
    })),
    patchContact: vi.fn(async () => ({ count: 1 })),
    setOptInToken: vi.fn(async () => ({ count: 1 })),
    contactByOptInTokenHash: vi.fn(async () => null),
    confirmOptIn: vi.fn(async () => ({ count: 1 })),
    createEvent: vi.fn(async (data: any) => data),
    rules: vi.fn(async () => []),
    settledCostsCents: vi.fn(async () => null),
    contacts: vi.fn(async () => []),
    interactions: vi.fn(async () => []),
    sales: vi.fn(async () => []),
    experiments: vi.fn(async () => []),
    pages: vi.fn(async () => []),
    pageEvents: vi.fn(async () => []),
    portalLinkByHash: vi.fn(async () => null),
    panelAggregates: vi.fn(async () => ({
      contactsByStage: {},
      consented: 0,
      interactionsByIntent: {},
      salesByStatus: { PAID: { count: 1, amountCents: 10000 } },
      buyers: [],
      pageEventsByKind: null,
      experiments: { total: 0, running: 0 },
    })),
    listTotals: vi.fn(async () => ({
      contacts: 0,
      interactions: 0,
      pages: 0,
      experiments: 0,
      sales: 0,
      rules: 0,
      portalLinks: 0,
    })),
    experimentEventCounts: vi.fn(async () => []),
    knownSaleIds: vi.fn(async () => new Set()),
    existingSales: vi.fn(async () => new Map()),
    updateSale: vi.fn(async () => ({ count: 1 })),
    backfillSaleContact: vi.fn(async () => ({ count: 0 })),
    campaignBelongsToBrand: vi.fn(async () => true),
    otherRunningExperiment: vi.fn(async () => null),
    experiment: vi.fn(async () => null),
    page: vi.fn(async () => null),
    eventExistsForVisitor: vi.fn(async () => false),
    deleteContact: vi.fn(async () => ({ count: 1 })),
    exportContact: vi.fn(async () => ({
      contact: { id: 'c1' },
      interactions: [],
      sales: [],
      truncated: false,
    })),
    updateContact: vi.fn(
      async (_o: string, _b: string, id: string, _r: number, data: any) => ({
        id,
        ...data,
      }),
    ),
    createSales: vi.fn(async (rows: any[]) => ({ count: rows.length })),
    agencyCounts: vi.fn(
      async (_org: string, brandIds: string[]) =>
        new Map(
          brandIds.map((id) => [
            id,
            {
              contactCount: 0,
              openInteractions: 0,
              sales: { salesByStatus: {}, buyers: [] },
            },
          ]),
        ),
    ),
    contactsByIdentity: vi.fn(async () => new Map()),
    createInteractions: vi.fn(async (rows: any[]) => ({ count: rows.length })),
    brandSocialComments: vi.fn(async () => []),
    contactConsents: vi.fn(async () => new Map()),
    portalLinks: vi.fn(async () => []),
    activePortalLinkCount: vi.fn(async () => 0),
    touchPortalLink: vi.fn(async () => ({})),
    createPortalLink: vi.fn(async (data: any) => ({ id: 'link1', ...data })),
    ...overrides.repo,
  };
  const brands: any = {
    getBrand: vi.fn(async () => ({ id: 'brandA', name: 'Marca A' })),
    getBrandOwnedStrict: vi.fn(async () => ({ id: 'brandA', name: 'Marca A' })),
    getBrandStrict: vi.fn(async () => ({ id: 'brandA', name: 'Marca A' })),
    getBrands: vi.fn(async () => [{ id: 'brandA', name: 'Marca A' }]),
    ...overrides.brands,
  };
  const roles: any = {
    getEffectivePermissions: vi.fn(async () => ({
      permissions: ['brands:read', 'brands:update', 'comments:read'],
    })),
    ...overrides.roles,
  };
  const notifications: any = {
    // Mocked email infra: never sends anything real in tests.
    sendEmail: vi.fn(async () => ({ status: 'queued' })),
    ...overrides.notifications,
  };
  return {
    service: new CommerceService(repo, brands, roles, notifications),
    repo,
    brands,
    roles,
    notifications,
  };
}

const submit = (service: CommerceService, body: Record<string, any> = {}) =>
  service.publicSubmit('page1', {
    fields: { nome: 'Terceiro', email: 'vitima@example.com' },
    consent: true,
    trackingConsent: false,
    ...body,
  } as any);

describe('item 6 — public submit never grants consent (H1)', () => {
  it('does not reactivate a REVOKED consent from an unauthenticated submit', async () => {
    const { service, repo } = makeService({
      repo: {
        contactByIdentity: vi.fn(async () => ({
          id: 'c1',
          stage: 'NOVO',
          consentStatus: 'REVOKED',
        })),
      },
    });
    const result = await submit(service);
    expect(repo.patchContact).not.toHaveBeenCalled();
    expect(repo.createContact).not.toHaveBeenCalled();
    expect(result.consentStatus).toBe('REVOKED');
    expect(result.consentPending).toBe(true);
    expect(result.canContact).toBe(false);
  });

  it('does not upgrade an existing UNKNOWN consent either', async () => {
    const { service, repo } = makeService({
      repo: {
        contactByIdentity: vi.fn(async () => ({
          id: 'c1',
          stage: 'NOVO',
          consentStatus: 'UNKNOWN',
        })),
      },
    });
    const result = await submit(service);
    expect(repo.patchContact).not.toHaveBeenCalled();
    expect(result.canContact).toBe(false);
  });

  it('creates a new contact as UNKNOWN with a pending opt-in request, never GRANTED', async () => {
    const { service, repo } = makeService();
    const result = await submit(service);
    expect(repo.createContact).toHaveBeenCalledTimes(1);
    const created = repo.createContact.mock.calls[0][0];
    expect(created.consentStatus).toBe('UNKNOWN');
    expect(created.consentAt).toBeNull();
    expect(created.data.consentRequested).toBe(true);
    expect(result.canContact).toBe(false);
    expect(result.consentPending).toBe(true);
  });

  it('keeps an already GRANTED consent contactable without touching it', async () => {
    const { service, repo } = makeService({
      repo: {
        contactByIdentity: vi.fn(async () => ({
          id: 'c1',
          stage: 'NOVO',
          consentStatus: 'GRANTED',
        })),
      },
    });
    const result = await submit(service, { consent: false });
    expect(repo.patchContact).not.toHaveBeenCalled();
    expect(result.consentStatus).toBe('GRANTED');
    expect(result.canContact).toBe(true);
  });
});

describe('item 6 — tracking attribution only after opt-in (H3)', () => {
  it('submit without tracking consent stores no variant/experiment/contact/UTM', async () => {
    const { service, repo } = makeService();
    await submit(service, {
      visitorKey: 'visitor-1',
      utm: { utm_source: 'instagram' },
    });
    expect(repo.runningExperimentForPage).not.toHaveBeenCalled();
    const event = repo.createEvent.mock.calls[0][0];
    expect(event.variant).toBeNull();
    expect(event.experimentId).toBeNull();
    expect(event.contactId).toBeNull();
    expect(event.utm).toEqual({});
  });

  it('submit with tracking consent attributes variant, contact and UTM', async () => {
    const { service, repo } = makeService();
    await submit(service, {
      trackingConsent: true,
      visitorKey: 'visitor-1',
      utm: { utm_source: 'instagram' },
    });
    const event = repo.createEvent.mock.calls[0][0];
    expect(['a', 'b']).toContain(event.variant);
    expect(event.experimentId).toBe('exp1');
    expect(event.contactId).toBe('contact1');
    expect(event.utm).toEqual({ source: 'instagram' });
  });

  it('view without tracking consent stores only the aggregate kind', async () => {
    const { service, repo } = makeService();
    const result = await service.publicEvent('page1', 'VIEW', {
      trackingConsent: false,
      visitorKey: 'visitor-1',
      utm: { utm_source: 'instagram' },
    });
    expect(result.variant).toBeNull();
    const event = repo.createEvent.mock.calls[0][0];
    expect(event.variant).toBeNull();
    expect(event.experimentId).toBeNull();
    expect(event.utm).toEqual({});
  });

  it('public page ignores the visitor identifier before tracking opt-in', async () => {
    const { service } = makeService();
    const before = await service.publicPage('page1', 'visitor-1');
    expect(before.variant).toBeNull();
    expect(before.experimentId).toBeNull();
    expect(before.data.headline).toBe('Headline padrão');
    const after = await service.publicPage('page1', 'visitor-1', true);
    expect(['a', 'b']).toContain(after.variant);
    expect(after.experimentId).toBe('exp1');
  });
});

describe('item 7 — brand-scoped costs, minimal portal DTO (H2)', () => {
  it('panel asks for costs of this brand only and nets against them', async () => {
    const { service, repo } = makeService({
      repo: { settledCostsCents: vi.fn(async () => 1234) },
    });
    const panel = await service.panel('org1', 'brandA', 'user1');
    expect(repo.settledCostsCents).toHaveBeenCalledWith('org1', 'brandA');
    expect(panel.costsCents).toBe(1234);
    expect(panel.netCents).toBe(10000 - 1234);
  });

  it('portal returns only the rendered fields — no costs/net/funnel/cohorts', async () => {
    const { service, repo } = makeService({
      repo: {
        portalLinkByHash: vi.fn(async () => ({
          id: 'link1',
          organizationId: 'org1',
          brandId: 'brandA',
          createdById: 'user1',
          revokedAt: null,
          expiresAt: new Date(Date.now() + 86400000),
        })),
        // Even if settled costs exist for the brand, they stay internal.
        settledCostsCents: vi.fn(async () => 999999),
      },
    });
    const portal = await service.portalView('a'.repeat(43)); // 32-byte base64url shape (L1)
    expect(repo.settledCostsCents).toHaveBeenCalledWith('org1', 'brandA');
    expect(Object.keys(portal.panel as object).sort()).toEqual([
      'contacts',
      'formSubmits',
      'pageViews',
      'revenueCents',
      'truncated',
    ]);
    expect(JSON.stringify(portal)).not.toContain('costsCents');
    expect(JSON.stringify(portal)).not.toContain('netCents');
    expect(JSON.stringify(portal)).not.toContain('999999');
    expect(portal.truncatedPages).toBe(false);
  });
});

describe('H4 — metrics from exact aggregates, truncation flagged', () => {
  it('panel uses SQL aggregates, never the capped workspace lists', async () => {
    const { service, repo } = makeService({
      repo: {
        panelAggregates: vi.fn(async () => ({
          contactsByStage: { NOVO: 600 },
          consented: 10,
          interactionsByIntent: { COMPRA: 700 },
          salesByStatus: { PAID: { count: 3000, amountCents: 900000 } },
          buyers: [],
          pageEventsByKind: { VIEW: 6000, SUBMIT: 60 },
          experiments: { total: 120, running: 1 },
        })),
      },
    });
    const panel = await service.panel('org1', 'brandA', 'user1');
    expect(repo.panelAggregates).toHaveBeenCalledWith('org1', 'brandA');
    expect(repo.contacts).not.toHaveBeenCalled();
    expect(repo.sales).not.toHaveBeenCalled();
    expect(panel.contacts).toBe(600);
    expect(panel.revenueCents).toBe(900000);
    expect(panel.pageViews).toBe(6000);
    expect(Object.values(panel.truncated).some(Boolean)).toBe(false);
  });

  it('workspace flags capped lists against exact totals', async () => {
    const { service } = makeService({
      repo: {
        contacts: vi.fn(async () => [{ id: 'c1' }]),
        portalLinks: vi.fn(async () => []),
        listTotals: vi.fn(async () => ({
          contacts: 501,
          interactions: 0,
          pages: 0,
          experiments: 0,
          sales: 0,
          rules: 0,
          portalLinks: 51,
        })),
      },
    });
    const workspace = await service.workspace('org1', 'brandA', 'user1');
    expect(workspace.totals.contacts).toBe(501);
    expect(workspace.truncated.contacts).toBe(true);
    expect(workspace.truncated.portalLinks).toBe(true);
    expect(workspace.truncated.sales).toBe(false);
  });

  it('agency overview flags brands beyond the 100-brand cap', async () => {
    const brands = Array.from({ length: 101 }, (_, i) => ({
      id: 'brand' + i,
      name: 'Marca ' + i,
    }));
    const { service, repo } = makeService({
      brands: { getBrands: vi.fn(async () => brands) },
    });
    const overview = await service.agencyOverview('org1', 'user1');
    // M8: one batched aggregate call for all 100 brands, not per-brand queries.
    expect(repo.agencyCounts).toHaveBeenCalledTimes(1);
    expect(repo.agencyCounts.mock.calls[0][1]).toHaveLength(100);
    expect(overview.clients).toHaveLength(100);
    expect(overview.totalBrands).toBe(101);
    expect(overview.truncatedBrands).toBe(true);
  });
});

describe('H5 — sale dedupe is per brand', () => {
  it('same source+order id under another brand is not a duplicate', async () => {
    // Brand A already imported manual/pedido-1; brand B imports the same id.
    const knownByBrand: Record<string, Map<string, any>> = {
      brandA: new Map([
        [
          'pedido-1',
          {
            id: 's1',
            externalId: 'pedido-1',
            status: 'PAID',
            amountCents: 5000,
            contactId: null,
          },
        ],
      ]),
      brandB: new Map(),
    };
    const { service, repo } = makeService({
      repo: {
        existingSales: vi.fn(
          async (_org: string, brand: string) => knownByBrand[brand],
        ),
      },
    });
    const body = {
      source: 'manual',
      format: 'json' as const,
      rows: [
        {
          id: 'pedido-1',
          amountCents: 5000,
          status: 'PAID',
          occurredAt: '2026-12-01',
        },
      ],
    };
    const forB = await service.importSales('org1', 'brandB', 'user1', body);
    expect(repo.existingSales).toHaveBeenCalledWith(
      'org1',
      'brandB',
      'manual',
      ['pedido-1'],
    );
    expect(forB.created).toBe(1);
    expect(forB.duplicates).toBe(0);
    expect(repo.createSales.mock.calls[0][0][0].brandId).toBe('brandB');
    const forA = await service.importSales('org1', 'brandA', 'user1', body);
    expect(forA.created).toBe(0);
    expect(forA.duplicates).toBe(1);
  });
});

describe('M1 — catalog URL HTTPS allowlist', () => {
  it('savePage rejects javascript:/http: catalog URLs, accepts https:', async () => {
    const { service, repo } = makeService({
      repo: {
        pageBySlug: vi.fn(async () => null),
        createPage: vi.fn(async (data: any) => ({ id: 'page9', ...data })),
      },
    });
    const input = (url: string) => ({
      data: {
        title: 'Loja',
        catalog: [{ id: 'p1', name: 'Produto', priceCents: 100, url }],
      },
    });
    await expect(
      service.savePage('org1', 'brandA', 'user1', input('javascript:alert(1)')),
    ).rejects.toThrow();
    await expect(
      service.savePage(
        'org1',
        'brandA',
        'user1',
        input('http://loja.exemplo/p'),
      ),
    ).rejects.toThrow();
    const saved = await service.savePage(
      'org1',
      'brandA',
      'user1',
      input('https://loja.exemplo/p'),
    );
    expect(saved.id).toBe('page9');
    expect(repo.createPage).toHaveBeenCalledTimes(1);
  });

  it('public page strips a legacy javascript: catalog URL instead of serving it', async () => {
    const { service } = makeService({
      repo: {
        publishedPageById: vi.fn(async () => ({
          ...page,
          data: {
            title: 'Loja',
            headline: 'Oi',
            catalog: [
              {
                id: 'p1',
                name: 'Produto',
                priceCents: 100,
                url: 'javascript:alert(1)',
              },
            ],
          },
        })),
      },
    });
    const result = await service.publicPage('page1');
    expect(result.data.catalog[0].url).toBe('');
  });
});

describe('M8 — batched import/sync (no N+1)', () => {
  it('importSales resolves contacts and rules once for the whole batch', async () => {
    const contact = {
      id: 'c1',
      stage: 'NOVO',
      tags: [] as string[],
      ownerId: null,
    };
    const { service, repo } = makeService({
      repo: {
        contactsByIdentity: vi.fn(
          async () => new Map([['email:a@x.y', contact]]),
        ),
        rules: vi.fn(async () => [
          {
            id: 'r1',
            priority: 1,
            enabled: true,
            data: {
              trigger: 'SALE',
              conditions: {},
              action: { type: 'ADD_TAG', tag: 'comprador' },
            },
          },
        ]),
      },
    });
    const rows = Array.from({ length: 50 }, (_, i) => ({
      id: 'pedido-' + i,
      email: 'a@x.y',
      amountCents: 5000,
      status: 'PAID',
      occurredAt: '2026-12-01',
    }));
    const result = await service.importSales('org1', 'brandA', 'user1', {
      source: 'manual',
      format: 'json',
      rows,
    });
    expect(result.created).toBe(50);
    expect(repo.contactsByIdentity).toHaveBeenCalledTimes(1);
    expect(repo.contactByIdentity).not.toHaveBeenCalled();
    // Rules loaded once per import, not once per automation row.
    expect(repo.rules).toHaveBeenCalledTimes(1);
    expect(repo.contact).not.toHaveBeenCalled();
    // Tag applied once (snapshot mutation), one merged patch per row max.
    expect(contact.tags).toEqual(['comprador']);
  });

  it('syncSocial inserts in one createMany and counts duplicates from it', async () => {
    const comments = Array.from({ length: 30 }, (_, i) => ({
      id: 'sc' + i,
      platformCommentId: 'pc' + i,
      integrationId: 'int1',
      authorName: 'Ana',
      authorUsername: 'ana',
      content: 'quero saber o preço',
      platformCreatedAt: new Date('2026-12-01'),
      post: { campaignId: 'camp1' },
    }));
    const { service, repo } = makeService({
      repo: {
        brandSocialComments: vi.fn(async () => comments),
        createInteractions: vi.fn(async (rows: any[]) => ({
          count: rows.length - 5,
        })),
        createInteraction: vi.fn(),
      },
    });
    const result = await service.syncSocial('org1', 'brandA', 'user1');
    expect(result).toMatchObject({ scanned: 30, created: 25, duplicates: 5 });
    expect(repo.createInteractions).toHaveBeenCalledTimes(1);
    expect(repo.createInteraction).not.toHaveBeenCalled();
  });
});

describe('audit mediums commerce M3/M5/M6/M7/M9', () => {
  it('M3: re-import PAID -> REFUNDED updates the known sale', async () => {
    const { service, repo } = makeService({
      repo: {
        existingSales: vi.fn(
          async () =>
            new Map([
              [
                'pedido-1',
                {
                  id: 's1',
                  externalId: 'pedido-1',
                  status: 'PAID',
                  amountCents: 5000,
                  contactId: null,
                },
              ],
            ]),
        ),
      },
    });
    const result = await service.importSales('org1', 'brandA', 'user1', {
      source: 'manual',
      format: 'json',
      rows: [
        {
          id: 'pedido-1',
          amountCents: 5000,
          status: 'REFUNDED',
          occurredAt: '2026-12-02',
        },
      ],
    });
    expect(result).toMatchObject({ created: 0, updated: 1, duplicates: 0 });
    expect(repo.updateSale.mock.calls[0][3].status).toBe('REFUNDED');
  });

  it('M7: updateContact recomputes identityKey and 409s on collision', async () => {
    const current = {
      id: 'c1',
      stage: 'NOVO',
      consentStatus: 'UNKNOWN',
      identityKey: 'email:old@exemplo.com',
      email: 'old@exemplo.com',
      phone: null,
      handle: null,
      consentAt: null,
      data: {},
    };
    const { service, repo } = makeService({
      repo: {
        contact: vi.fn(async () => current),
        contactByIdentity: vi.fn(async (_o: string, _b: string, key: string) =>
          key === 'email:taken@exemplo.com' ? { id: 'other' } : null,
        ),
      },
    });
    await expect(
      service.updateContact(
        'org1',
        'brandA',
        'user1',
        'c1',
        { email: 'taken@exemplo.com' },
        1,
      ),
    ).rejects.toThrow(/Já existe um contato/);
    await service.updateContact(
      'org1',
      'brandA',
      'user1',
      'c1',
      { email: 'new@exemplo.com' },
      1,
    );
    expect(repo.updateContact.mock.calls[0][4].identityKey).toBe(
      'email:new@exemplo.com',
    );
  });

  it('M6: FLAG_HUMAN/ADD_NOTE actually patch the contact', async () => {
    const contact = {
      id: 'c1',
      stage: 'NOVO',
      tags: [] as string[],
      ownerId: null,
      consentStatus: 'UNKNOWN',
      data: {} as any,
    };
    const { service, repo } = makeService({
      repo: {
        contact: vi.fn(async () => contact),
        rules: vi.fn(async () => [
          {
            id: 'r1',
            priority: 1,
            enabled: true,
            data: {
              trigger: 'INTERACTION',
              conditions: { intent: 'RECLAMACAO' },
              action: { type: 'FLAG_HUMAN' },
              stopOnMatch: false,
            },
          },
          {
            id: 'r2',
            priority: 2,
            enabled: true,
            data: {
              trigger: 'INTERACTION',
              conditions: { intent: 'RECLAMACAO' },
              action: { type: 'ADD_NOTE', note: 'ligar hoje' },
              stopOnMatch: false,
            },
          },
        ]),
        createInteraction: vi.fn(async (data: any) => ({
          row: { id: 'i1', ...data },
          duplicate: false,
        })),
      },
    });
    await service.addInteraction('org1', 'brandA', 'user1', {
      source: 'manual',
      content: 'quero reembolso, produto quebrado',
      contactId: 'c1',
    });
    const patch = repo.patchContact.mock.calls[0][3];
    expect(patch.data.humanFlag).toBeTruthy();
    expect(patch.data.automationNotes[0].note).toBe('ligar hoje');
  });

  it('M5: second RUNNING experiment on same page is refused; DONE is terminal', async () => {
    const exp = {
      id: 'e2',
      pageId: 'page1',
      status: 'DRAFT',
      name: 'B',
      data: experiment.data,
    };
    const { service } = makeService({
      repo: {
        experiment: vi.fn(async () => exp),
        otherRunningExperiment: vi.fn(async () => ({ id: 'e1', name: 'A' })),
        updateExperiment: vi.fn(async () => exp),
      },
    });
    await expect(
      service.experimentStatus('org1', 'brandA', 'user1', 'e2', 'RUNNING', 1),
    ).rejects.toThrow(/Já existe um experimento/);
    const done = makeService({
      repo: { experiment: vi.fn(async () => ({ ...exp, status: 'DONE' })) },
    });
    await expect(
      done.service.experimentStatus(
        'org1',
        'brandA',
        'user1',
        'e2',
        'RUNNING',
        1,
      ),
    ).rejects.toThrow(/não permitida/);
  });

  it('M5: duplicate visitor VIEW is not double-counted', async () => {
    const { service, repo } = makeService({
      repo: { eventExistsForVisitor: vi.fn(async () => true) },
    });
    const result = await service.publicEvent('page1', 'VIEW', {
      trackingConsent: true,
      visitorKey: 'visitor-1',
    });
    expect(result).toMatchObject({ recorded: false, duplicate: true });
    expect(repo.createEvent).not.toHaveBeenCalled();
  });

  it('M9: contact export/delete go through brand-scoped repo', async () => {
    const { service, repo } = makeService();
    await expect(
      service.exportContact('org1', 'brandA', 'user1', 'c1'),
    ).resolves.toMatchObject({ contact: { id: 'c1' } });
    await expect(
      service.deleteContact('org1', 'brandA', 'user1', 'c1'),
    ).resolves.toEqual({ deleted: true });
    expect(repo.deleteContact).toHaveBeenCalledWith('org1', 'brandA', 'c1');
  });
});

describe('audit lows commerce L1-L3/L5/L7', () => {
  it('L1: malformed portal token is rejected before lookup; empty label and cap enforced', async () => {
    const { service, repo } = makeService();
    await expect(service.portalView('short')).rejects.toThrow(
      /Portal indisponível/,
    );
    expect(repo.portalLinkByHash).not.toHaveBeenCalled();
    await expect(
      service.createPortalLink('org1', 'brandA', 'user1', '  ', 30),
    ).rejects.toThrow(/rótulo/);
    const capped = makeService({
      repo: { activePortalLinkCount: vi.fn(async () => 20) },
    });
    await expect(
      capped.service.createPortalLink('org1', 'brandA', 'user1', 'Cliente', 30),
    ).rejects.toThrow(/20 links ativos/);
  });

  it('L2/L3: pageLink uses configured origin; wrong public slug does not serve', async () => {
    const { service } = makeService({
      repo: { page: vi.fn(async () => page) },
    });
    const previous = process.env.FRONTEND_URL;
    process.env.FRONTEND_URL = 'https://loja.example.com/algum-caminho';
    try {
      const link = await service.pageLink('org1', 'brandA', 'user1', 'page1');
      expect(
        link.url.startsWith('https://loja.example.com/share/p/page1/loja'),
      ).toBe(true);
    } finally {
      if (previous === undefined) delete process.env.FRONTEND_URL;
      else process.env.FRONTEND_URL = previous;
    }
    await expect(
      service.publicPage('page1', undefined, false, 'outro-slug'),
    ).rejects.toThrow(/Página indisponível/);
    await expect(
      service.publicPage('page1', undefined, false, 'loja'),
    ).resolves.toMatchObject({ slug: 'loja' });
  });

  it('L5: workspace turns autoReplyAllowed off after consent revocation', async () => {
    const { service } = makeService({
      repo: {
        interactions: vi.fn(async () => [
          { id: 'i1', contactId: 'c1', data: { autoReplyAllowed: true } },
          { id: 'i2', contactId: 'c2', data: { autoReplyAllowed: true } },
        ]),
        contactConsents: vi.fn(
          async () =>
            new Map([
              ['c1', 'REVOKED'],
              ['c2', 'GRANTED'],
            ]),
        ),
      },
    });
    const workspace = await service.workspace('org1', 'brandA', 'user1');
    expect(workspace.interactions[0].data.autoReplyAllowed).toBe(false);
    expect(workspace.interactions[1].data.autoReplyAllowed).toBe(true);
  });

  it('L7: phone-only form populates phone identity; invalid e-mail rejected', async () => {
    const phonePage = {
      ...page,
      data: {
        title: 'Loja',
        formFields: [
          { key: 'nome', label: 'Nome', type: 'text', required: true },
          { key: 'whats', label: 'WhatsApp', type: 'phone', required: true },
        ],
      },
    };
    const { service, repo } = makeService({
      repo: { publishedPageById: vi.fn(async () => phonePage) },
    });
    await service.publicSubmit('page1', {
      fields: { nome: 'Lead', whats: '+55 (11) 99999-0000' },
      consent: false,
      trackingConsent: false,
    } as any);
    expect(repo.contactByIdentity).toHaveBeenCalledWith(
      'org1',
      'brandA',
      'phone:5511999990000',
    );
    expect(repo.createContact.mock.calls[0][0]).toMatchObject({
      identityKey: 'phone:5511999990000',
      phone: '5511999990000',
      email: null,
    });
    const emailForm = makeService();
    await expect(
      submit(emailForm.service, {
        fields: { nome: 'X', email: 'nao-e-email' },
      }),
    ).rejects.toThrow(/e-mail válido/);
  });

  it('L7: symbol-only import source is rejected instead of merging into pagina', async () => {
    const { service } = makeService();
    await expect(
      service.importSales('org1', 'brandA', 'user1', {
        source: '***',
        format: 'json',
        rows: [],
      }),
    ).rejects.toThrow(/origem de importação/);
  });
});

describe('Front C — double opt-in obrigatório para leads de página pública', () => {
  it('submit com consentimento envia link, guarda só o hash e NÃO torna contactável', async () => {
    const { service, repo, notifications } = makeService();
    const result: any = await submit(service);
    expect(result.consentStatus).toBe('UNKNOWN');
    expect(result.canContact).toBe(false);
    expect(result.optInRequired).toBe(true);
    expect(result.optInEmailSent).toBe(true);
    // Token persisted only as a 64-char hex hash, with expiry.
    expect(repo.setOptInToken).toHaveBeenCalledTimes(1);
    const stored = repo.setOptInToken.mock.calls[0][3];
    expect(stored.optInTokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(stored.optInTokenExpiresAt.getTime()).toBeGreaterThan(Date.now());
    // The raw token goes only into the e-mailed link, and its hash matches.
    const html = notifications.sendEmail.mock.calls[0][2];
    const token = html.match(/\/share\/confirmar\/([A-Za-z0-9_-]+)/)[1];
    const { createHash } = await import('crypto');
    expect(createHash('sha256').update(token).digest('hex')).toBe(
      stored.optInTokenHash,
    );
    expect(JSON.stringify(result)).not.toContain(token);
  });

  it('sem consentimento no checkbox, nenhum e-mail de confirmação é enviado', async () => {
    const { service, repo, notifications } = makeService();
    const result: any = await submit(service, { consent: false });
    expect(result.optInRequired).toBe(false);
    expect(repo.setOptInToken).not.toHaveBeenCalled();
    expect(notifications.sendEmail).not.toHaveBeenCalled();
  });

  it('reenvio dentro do intervalo mínimo é throttled (sem rotacionar o token)', async () => {
    const recent = new Date(Date.now() - 60_000);
    const { service, repo, notifications } = makeService({
      repo: {
        contactByIdentity: vi.fn(async () => ({
          id: 'c1',
          stage: 'NOVO',
          consentStatus: 'UNKNOWN',
          optInLastSentAt: recent,
          optInSendCount: 1,
          optInSendWindowStartAt: recent,
        })),
      },
    });
    const result: any = await submit(service);
    expect(result.optInThrottled).toBe(true);
    expect(result.optInEmailSent).toBe(false);
    expect(repo.setOptInToken).not.toHaveBeenCalled();
    expect(notifications.sendEmail).not.toHaveBeenCalled();
    expect(result.canContact).toBe(false);
  });

  it('confirmar pelo token concede consentimento (single-use via CAS no repo)', async () => {
    const { createHash } = await import('crypto');
    const token = 'token-de-teste-1234567890';
    const hash = createHash('sha256').update(token).digest('hex');
    const { service, repo } = makeService({
      repo: {
        contactByOptInTokenHash: vi.fn(async (h: string) =>
          h === hash
            ? {
                id: 'c1',
                consentStatus: 'UNKNOWN',
                optInTokenExpiresAt: new Date(Date.now() + 60_000),
                data: { consentRequested: true },
              }
            : null,
        ),
      },
    });
    const result = await service.confirmLeadOptIn(token);
    expect(result.confirmed).toBe(true);
    expect(repo.confirmOptIn).toHaveBeenCalledTimes(1);
    const data = repo.confirmOptIn.mock.calls[0][3];
    expect(data.consentSource).toBe('double-opt-in-confirmado');
    expect(data.consentHistory.at(-1)).toMatchObject({
      status: 'GRANTED',
      source: 'double-opt-in',
    });
  });

  it('token expirado ou desconhecido recebe resposta genérica e não concede nada', async () => {
    const { service, repo } = makeService({
      repo: {
        contactByOptInTokenHash: vi.fn(async () => ({
          id: 'c1',
          consentStatus: 'UNKNOWN',
          optInTokenExpiresAt: new Date(Date.now() - 1000),
          data: {},
        })),
      },
    });
    const expired = await service.confirmLeadOptIn('token-expirado-123');
    expect(expired.confirmed).toBe(false);
    expect(repo.confirmOptIn).not.toHaveBeenCalled();

    const { service: service2 } = makeService();
    const unknown = await service2.confirmLeadOptIn('token-inexistente-123');
    expect(unknown.confirmed).toBe(false);
    expect(unknown.message).toBe(expired.message);
  });

  it('reenvio responde genérico e só envia para lead pendente que pediu contato', async () => {
    const { service, notifications } = makeService({
      repo: {
        contactByIdentity: vi.fn(async () => ({
          id: 'c1',
          consentStatus: 'UNKNOWN',
          data: { consentRequested: true },
        })),
      },
    });
    const result = await service.resendLeadOptIn(
      'page1',
      'Lead@Example.com',
    );
    expect(result.received).toBe(true);
    expect(notifications.sendEmail).toHaveBeenCalledTimes(1);

    const { service: service2, notifications: notifications2 } = makeService();
    const generic = await service2.resendLeadOptIn(
      'page1',
      'ninguem@example.com',
    );
    expect(generic.message).toBe(result.message);
    expect(notifications2.sendEmail).not.toHaveBeenCalled();
  });
});
