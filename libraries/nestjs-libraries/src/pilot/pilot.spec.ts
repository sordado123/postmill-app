import { describe, expect, it, vi } from 'vitest';

// Heavy collaborators are stubbed: these specs cover pilot rules only
// (policy resolution, spend reserve/reconcile/release, quality gates,
// pause/audit and learning guards), never providers or the network.
vi.mock('@postmill-ai/helpers/billing/payments.env', () => ({ billingEnabled: () => false }));
vi.mock('../production/production.service', () => ({ ProductionService: class {} }));
vi.mock('../brands/brands.service', () => ({ BrandsService: class {} }));
vi.mock('../brands/business-profile', () => ({ businessProfileContext: () => '' }));
vi.mock('../database/prisma/roles/roles.service', () => ({ RolesService: class {} }));
vi.mock('../database/prisma/integrations/integration.service', () => ({ IntegrationService: class {} }));
vi.mock('../database/prisma/campaigns/campaigns.service', () => ({ CampaignsService: class {} }));
vi.mock('../database/prisma/posts/posts.service', () => ({ PostsService: class {} }));
vi.mock('../database/prisma/subscriptions/subscription.service', () => ({ SubscriptionService: class {} }));
vi.mock('../database/prisma/organizations/organization.service', () => ({ OrganizationService: class {} }));
vi.mock('../database/prisma/subscriptions/subscription.liveness', () => ({ isOrgReadOnly: () => false }));
vi.mock('../database/prisma/subscriptions/effective.limits', () => ({ resolvePlanOptions: () => ({ options: {} }) }));
vi.mock('../database/prisma/notifications/notification.service', () => ({ NotificationService: class {} }));
vi.mock('../inngest/inngest.client', () => ({ isInngestEnabled: () => true }));
vi.mock('../media/design-render/design-render.service', () => ({ DesignRenderService: class {} }));
vi.mock('../ai/ai-model.provider', () => ({ AIModelProvider: class {} }));
vi.mock('../analytics/analytics.service', () => ({ AnalyticsService: class {} }));
vi.mock('./pilot.artifact', () => ({ PilotArtifactService: class {} }));

import { PilotRepository } from '../database/prisma/pilot/pilot.repository';
import { PilotService, pilotErrorUncertain } from './pilot.service';
import { PilotQualityService } from './pilot.quality';
import { PilotLearningService } from './pilot.learning';
import { defaultPilotConfig } from '@postmill-ai/helpers/organicat/pilot';

const policy = (mode: string, paused = false, dailyCents: number | null = 1000, monthlyCents: number | null = 5000) =>
  ({ mode, paused, dailyCents, monthlyCents });

function fakeRepo(tx: any) {
  const transaction = { model: { $transaction: (work: any) => work(tx) } };
  return new PilotRepository({ model: {} } as any, transaction as any);
}
function reserveTx(overrides: any = {}) {
  return {
    $queryRaw: vi.fn(async () => []),
    pilotSpend: {
      findUnique: vi.fn(async () => null),
      findMany: vi.fn(async () => []),
      create: vi.fn(async ({ data }: any) => ({ id: 'spend-1', ...data })),
      update: vi.fn(async ({ data }: any) => ({ id: 'spend-1', ...data })),
      updateMany: vi.fn(async ({ data }: any) => ({ count: 1, ...data })),
      findUniqueOrThrow: vi.fn(async () => ({ id: 'spend-1', status: 'SETTLED' })),
    },
    pilotRun: { findFirst: vi.fn(async () => ({ id: 'run-1' })) },
    pilotPolicy: {
      findMany: vi.fn(async () => [{ scopeKey: 'ORG', data: policy('AUTO') }]),
      findUnique: vi.fn(async () => ({ data: policy('AUTO') })),
      upsert: vi.fn(async () => ({})),
    },
    pilotEvent: { create: vi.fn(async () => ({})) },
    ...overrides,
  };
}

describe('spend reserve (F7-02)', () => {
  it('reserves atomically as SENT before the paid call', async () => {
    const tx = reserveTx();
    const spend = await fakeRepo(tx).reserve('org', 'run-1', 'quality:x', ['ORG'], {}, 120);
    expect(spend.status).toBe('SENT');
    expect(tx.pilotSpend.create).toHaveBeenCalledOnce();
  });
  it('counts pending and uncertain reservations against the cap', async () => {
    const tx = reserveTx();
    // M3: totals come from one SQL aggregate (950 unsettled), never from
    // loading every non-RELEASED spend row under the org lock.
    tx.$queryRaw = vi.fn(async () => [{ key: 'ORG', daily: 950n, monthly: 950n }]);
    await expect(fakeRepo(tx).reserve('org', 'run-1', 'k', ['ORG'], {}, 120)).rejects.toThrow(/Verba insuficiente/);
    expect(tx.pilotSpend.create).not.toHaveBeenCalled();
    expect(tx.pilotSpend.findMany).not.toHaveBeenCalled();
  });
  it('settled-in-window aggregate below the cap still reserves', async () => {
    const tx = reserveTx();
    tx.$queryRaw = vi.fn(async () => [{ key: 'ORG', daily: 100, monthly: 400 }]);
    const spend = await fakeRepo(tx).reserve('org', 'run-1', 'k', ['ORG'], {}, 120);
    expect(spend.status).toBe('SENT');
    expect(tx.pilotSpend.findMany).not.toHaveBeenCalled();
  });
  it('manual or paused policy blocks paid calls', async () => {
    const manual = reserveTx();
    manual.pilotPolicy.findMany = vi.fn(async () => [{ scopeKey: 'ORG', data: policy('MANUAL') }]);
    await expect(fakeRepo(manual).reserve('org', 'run-1', 'k', ['ORG'], {}, 1)).rejects.toThrow(/impede chamadas pagas/);
    const paused = reserveTx();
    paused.pilotPolicy.findMany = vi.fn(async () => [{ scopeKey: 'ORG', data: policy('AUTO', true) }]);
    await expect(fakeRepo(paused).reserve('org', 'run-1', 'k', ['ORG'], {}, 1)).rejects.toThrow(/impede chamadas pagas/);
  });
  it('organization without explicit caps cannot spend', async () => {
    const tx = reserveTx();
    tx.pilotPolicy.findMany = vi.fn(async () => [{ scopeKey: 'ORG', data: policy('AUTO', false, null, null) }]);
    await expect(fakeRepo(tx).reserve('org', 'run-1', 'k', ['ORG'], {}, 1)).rejects.toThrow(/tetos financeiros/);
  });
  it('an already-sent call is never repeated blindly', async () => {
    const tx = reserveTx();
    tx.pilotSpend.findUnique = vi.fn(async () => ({ id: 'spend-1', status: 'UNKNOWN', result: null }));
    await expect(fakeRepo(tx).reserve('org', 'run-1', 'k', ['ORG'], {}, 1)).rejects.toThrow(/Concilie/);
  });
  it('a completed call result is reused without a new reserve', async () => {
    const tx = reserveTx();
    tx.pilotSpend.findUnique = vi.fn(async () => ({ id: 'spend-1', status: 'SENT', result: [{ domain: 'VISUAL' }] }));
    const spend = await fakeRepo(tx).reserve('org', 'run-1', 'k', ['ORG'], {}, 1);
    expect(spend.result).toBeTruthy();
    expect(tx.pilotSpend.create).not.toHaveBeenCalled();
  });
});

describe('spend reconcile/release (F7-02)', () => {
  const reconcileTx = (reservedCents = 120, spend: any = {}) => {
    const tx = reserveTx();
    const row = { id: 'spend-1', runId: 'run-1', reservedCents, status: 'UNKNOWN', result: null, run: { operationId: 'op-1', status: 'UNCERTAIN', leaseUntil: null }, ...spend };
    tx.pilotSpend.findFirst = vi.fn(async () => row);
    tx.pilotSpend.findUniqueOrThrow = vi.fn(async () => ({ ...row, status: 'SETTLED', actualCents: 90 }));
    return tx;
  };
  it('zero requires explicit no-charge confirmation, then releases', async () => {
    await expect(fakeRepo(reconcileTx()).reconcile('org', 'spend-1', 0, 'rcpt', 'nota longa o bastante', 'user', false))
      .rejects.toThrow(/ausência de cobrança/);
    const tx = reconcileTx();
    const result = await fakeRepo(tx).reconcile('org', 'spend-1', 0, 'rcpt', 'nota longa o bastante', 'user', true);
    expect(tx.pilotSpend.updateMany.mock.calls[0][0].data.status).toBe('RELEASED');
    expect(tx.pilotEvent.create).toHaveBeenCalledOnce();
  });
  it('settles at the confirmed amount and audits it', async () => {
    const tx = reconcileTx();
    const result = await fakeRepo(tx).reconcile('org', 'spend-1', 90, 'rcpt', 'nota longa o bastante', 'user', false);
    expect(result.status).toBe('SETTLED');
    expect(tx.pilotSpend.updateMany.mock.calls[0][0].where).toEqual({ id: 'spend-1', status: 'UNKNOWN' });
    expect(tx.pilotPolicy.upsert).not.toHaveBeenCalled();
  });
  it('an overrun pauses the whole organization autopilot', async () => {
    const tx = reconcileTx(100);
    await fakeRepo(tx).reconcile('org', 'spend-1', 150, 'rcpt', 'nota longa o bastante', 'user', false);
    expect(tx.pilotPolicy.upsert).toHaveBeenCalledOnce();
    expect(tx.pilotPolicy.upsert.mock.calls[0][0].update.data.paused).toBe(true);
  });
});

describe('policy context (F7-01/F7-05)', () => {
  const serviceWith = (policies: any[]) => new PilotService(
    { policies: vi.fn(async () => policies), policiesByKeys: vi.fn(async (_org: string, keys: string[]) => policies.filter((p: any) => keys.includes(p.scopeKey))) } as any,
    {} as any, {} as any, {} as any, {} as any, {} as any, {} as any,
    {} as any, {} as any, {} as any, {} as any, {} as any,
  );
  const config = { ...defaultPilotConfig, name: 'Rotina', mode: 'AUTO' as const, campaignId: 'camp-1', destinations: [{ integrationId: 'chan-1', settings: {} }] };
  it('strongest restriction among org/brand/campaign/destination wins', async () => {
    const service = serviceWith([
      { scopeKey: 'ORG', revision: 1, data: policy('AUTO') },
      { scopeKey: 'BRAND:brand-1', revision: 1, data: policy('AUTO') },
      { scopeKey: 'CAMPAIGN:camp-1', revision: 1, data: policy('COPILOT') },
      { scopeKey: 'DESTINATION:chan-1', revision: 1, data: policy('AUTO') },
    ]);
    const context = await service.context('org', 'brand-1', config);
    expect(context.mode).toBe('COPILOT');
    expect(context.paused).toBe(false);
  });
  it('any paused scope pauses the operation; missing org policy defaults to manual', async () => {
    const paused = await serviceWith([
      { scopeKey: 'ORG', revision: 1, data: policy('AUTO') },
      { scopeKey: 'DESTINATION:chan-1', revision: 2, data: policy('AUTO', true) },
    ]).context('org', 'brand-1', config);
    expect(paused.paused).toBe(true);
    const bare = await serviceWith([]).context('org', 'brand-1', config);
    expect(bare.mode).toBe('MANUAL');
  });
});

describe('pause and audit (F7-05)', () => {
  it('pausing a run records an audit event and notes in-flight calls', async () => {
    const repo = {
      run: vi.fn(async () => ({ id: 'run-1', operationId: 'op-1', operation: { brandId: 'brand-1' } })),
      pauseRun: vi.fn(async () => ({ count: 1 })),
      event: vi.fn(async () => ({})),
    };
    const service = new PilotService(repo as any, {} as any, {} as any, {} as any,
      { getEffectivePermissions: vi.fn(async () => ({ permissions: ['brands:update'] })) } as any,
      {} as any, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any);
    await expect(service.pauseRun('org', 'brand-1', 'run-1', 'user')).resolves.toEqual({ paused: true });
    expect(repo.event).toHaveBeenCalledWith('op-1', 'RUN_PAUSED', { inFlightCallsAreNotCancelled: true }, 'run-1', 'user');
  });
});

describe('quality gates (F7-03)', () => {
  it('AI review never overrides a critical block and doubt stays in review', async () => {
    const ai = { generateObjectWithModel: vi.fn(async () => ({ editorial: true, visual: true, commercial: false, reasons: ['preço sem confirmação'] })) };
    const quality = new PilotQualityService({} as any, {} as any, {} as any, ai as any);
    const report: any = {
      canUseAi: true, pages: [], brand: { businessProfile: null, businessProfileRevision: 1 },
      data: { title: 't', sources: 's', scenes: [], caption: 'c', recipe: { constraints: '' } },
      checks: [
        { domain: 'TECHNICAL', status: 'BLOCK', reason: 'duração' },
        { domain: 'VISUAL', status: 'REVIEW', reason: '' },
        { domain: 'EDITORIAL', status: 'REVIEW', reason: '' },
        { domain: 'COMMERCIAL', status: 'REVIEW', reason: '' },
      ],
    };
    const config: any = { ai: { provider: 'p', version: 'v1', model: 'm' } };
    const checks = await quality.aiReview('org', report, config);
    expect(checks.find(c => c.domain === 'TECHNICAL')?.status).toBe('BLOCK');
    expect(checks.find(c => c.domain === 'VISUAL')?.status).toBe('PASS');
    expect(checks.find(c => c.domain === 'COMMERCIAL')?.status).toBe('REVIEW');
  });
});

describe('learning guard (F7-06)', () => {
  it('insufficient comparable data cannot change future runs', async () => {
    const run = {
      id: 'run-1', operationId: 'op-1',
      operation: { brandId: 'brand-1', revision: 1, data: { ...defaultPilotConfig, name: 'Rotina', projectIds: ['p1'] } },
      learning: { '48': { status: 'INSUFFICIENT', hypothesis: 'h', proposedHour: 10, originalHour: 9, applied: false, reverted: false } },
    };
    const learning = new PilotLearningService(
      { run: vi.fn(async () => run), experiment: vi.fn() } as any,
      {} as any,
      { permission: vi.fn(async () => undefined) } as any,
      {} as any,
    );
    await expect(learning.apply('org', 'brand-1', 'run-1', '48', false, 'user')).rejects.toThrow(/amostra comparável/);
  });
});

describe('audit H1: reconcile never frees an in-flight SENT spend', () => {
  const txWith = (spend: any) => {
    const tx = reserveTx();
    tx.pilotSpend.findFirst = vi.fn(async () => spend);
    tx.pilotSpend.findUniqueOrThrow = vi.fn(async () => ({ ...spend, status: 'SETTLED' }));
    return tx;
  };
  const base = { id: 'spend-1', runId: 'run-1', reservedCents: 120, status: 'SENT', result: null };
  it('blocks reconcile while the run holds a live lease and no result exists', async () => {
    const tx = txWith({ ...base, run: { operationId: 'op-1', status: 'RUNNING', leaseUntil: new Date(Date.now() + 600000) } });
    await expect(fakeRepo(tx).reconcile('org', 'spend-1', 0, 'rcpt', 'nota longa o bastante', 'user', true))
      .rejects.toThrow(/em andamento/);
    expect(tx.pilotSpend.updateMany).not.toHaveBeenCalled();
  });
  it('allows reconcile once the result is recorded (awaiting bill)', async () => {
    const tx = txWith({ ...base, result: [{ domain: 'VISUAL' }], run: { operationId: 'op-1', status: 'RUNNING', leaseUntil: new Date(Date.now() + 600000) } });
    await fakeRepo(tx).reconcile('org', 'spend-1', 90, 'rcpt', 'nota longa o bastante', 'user', false);
    expect(tx.pilotSpend.updateMany.mock.calls[0][0].where).toEqual({ id: 'spend-1', status: 'SENT' });
  });
  it('allows reconcile after the lease expired with no result', async () => {
    const tx = txWith({ ...base, run: { operationId: 'op-1', status: 'UNCERTAIN', leaseUntil: null } });
    await fakeRepo(tx).reconcile('org', 'spend-1', 0, 'rcpt', 'nota longa o bastante', 'user', true);
    expect(tx.pilotSpend.updateMany).toHaveBeenCalledOnce();
  });
  it('completeSpend/spendStatus only transition out of SENT', async () => {
    const updateMany = vi.fn(async () => ({ count: 0 }));
    const repo = new PilotRepository({ model: { pilotSpend: { updateMany } } } as any, {} as any);
    await expect(repo.completeSpend('spend-1', { ok: true })).resolves.toEqual({ count: 0 });
    await expect(repo.spendStatus('spend-1', 'UNKNOWN')).resolves.toEqual({ count: 0 });
    expect(updateMany.mock.calls[0][0].where).toEqual({ id: 'spend-1', status: 'SENT' });
    expect(updateMany.mock.calls[1][0].where).toEqual({ id: 'spend-1', status: 'SENT' });
  });
});

describe('audit H2/H4: claim, lease and attempts', () => {
  const repoWith = (model: any) => new PilotRepository({ model, $queryRaw: vi.fn(async () => []) } as any, {} as any);
  it('WAIT_EXPORT polls do not consume attempts', async () => {
    const updateMany = vi.fn(async () => ({ count: 1 }));
    const repo = repoWith({
      pilotRun: {
        findFirst: vi.fn()
          .mockResolvedValueOnce(null) // not stale
          .mockResolvedValueOnce({ status: 'WAIT_EXPORT', attempts: 39, nextAt: new Date(Date.now() - 1000) })
          .mockResolvedValueOnce({ id: 'run-1', status: 'RUNNING', leaseToken: 'tok' }),
        updateMany,
      },
    });
    const { run } = await repo.claim('org', 'run-1');
    expect(run?.status).toBe('RUNNING');
    expect(updateMany.mock.calls[0][0].data.attempts).toBeUndefined();
    expect(updateMany.mock.calls[0][0].data.leaseToken).toBeTruthy();
  });
  it('exhausted QUEUED runs become BLOCKED with an audit event, not a silent skip', async () => {
    const updateMany = vi.fn(async () => ({ count: 1 }));
    const eventCreate = vi.fn(async () => ({}));
    const repo = repoWith({
      pilotRun: {
        findFirst: vi.fn()
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce({ status: 'QUEUED', attempts: 40, nextAt: new Date(Date.now() - 1000) })
          .mockResolvedValueOnce({ id: 'run-1', operationId: 'op-1', stage: 'QUALITY', operation: { organizationId: 'org' } }),
        updateMany,
      },
      pilotEvent: { create: eventCreate },
    });
    await expect(repo.claim('org', 'run-1')).resolves.toEqual({ run: null, exhausted: true });
    expect(updateMany.mock.calls[0][0].data.status).toBe('BLOCKED');
    expect(eventCreate.mock.calls[0][0].data.code).toBe('BLOCKED');
  });
  it('a stale RUNNING lease becomes UNCERTAIN with an audit event', async () => {
    const leaseUntil = new Date(Date.now() - 1000);
    const updateMany = vi.fn(async () => ({ count: 1 }));
    const eventCreate = vi.fn(async () => ({}));
    const repo = repoWith({
      pilotRun: {
        findFirst: vi.fn(async () => ({ id: 'run-1', operationId: 'op-1', stage: 'PREPARE', status: 'RUNNING', leaseUntil })),
        updateMany,
      },
      pilotEvent: { create: eventCreate },
    });
    await expect(repo.claim('org', 'run-1')).resolves.toEqual({ run: null, stale: true });
    expect(updateMany.mock.calls[0][0].data).toMatchObject({ status: 'UNCERTAIN', leaseToken: null });
    expect(eventCreate.mock.calls[0][0].data.code).toBe('OUTCOME_UNCERTAIN');
  });
  it('deterministic errors are BLOCKED, side-effecting unknowns stay UNCERTAIN', () => {
    expect(pilotErrorUncertain(new Error('Tarifa ausente ou vencida.'), 'PREPARE')).toBe(false);
    expect(pilotErrorUncertain(Object.assign(new Error('zod'), { name: 'ZodError' }), 'QUALITY')).toBe(false);
    expect(pilotErrorUncertain({ getStatus: () => 409 }, 'EXPORT')).toBe(false);
    expect(pilotErrorUncertain(new Error('sharp exploded'), 'WAIT_EXPORT')).toBe(false);
    expect(pilotErrorUncertain(new Error('socket reset'), 'PREPARE')).toBe(true);
    expect(pilotErrorUncertain(new Error('socket reset'), 'SCHEDULE')).toBe(true);
  });
});

describe('audit H2: UNCERTAIN resume/abandon exits', () => {
  const serviceWith = (repo: any) => new PilotService(repo,
    {} as any, {} as any, {} as any,
    { getEffectivePermissions: vi.fn(async () => ({ permissions: ['brands:update'] })) } as any,
    {} as any, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any);
  const uncertainRun = { projectId: 'selected', id: 'run-1', operationId: 'op-1', status: 'UNCERTAIN', stage: 'PREPARE', outputId: null, postIds: [], operation: { brandId: 'brand-1', revision: 3 } };
  it('resume refuses while an UNKNOWN spend is unreconciled', async () => {
    const repo = {
      run: vi.fn(async () => uncertainRun),
      runSpends: vi.fn(async () => [{ status: 'UNKNOWN', result: null }]),
      resume: vi.fn(), event: vi.fn(),
    };
    const service = serviceWith(repo);
    (service as any).gate = vi.fn(async () => ({ config: { ...defaultPilotConfig, projectIds: ['selected'] } }));
    await expect(service.resume('org', 'brand-1', 'run-1', new Date(Date.now() + 3600000).toISOString(), 'user'))
      .rejects.toThrow(/Concilie primeiro/);
    expect(repo.resume).not.toHaveBeenCalled();
  });
  it('resume after reconciliation requeues adopting the current operation revision', async () => {
    const repo = {
      run: vi.fn(async () => uncertainRun),
      runSpends: vi.fn(async () => [{ status: 'SETTLED', result: { ok: true } }]),
      resume: vi.fn(async () => ({ resumed: true })), event: vi.fn(async () => ({})),
    };
    const service = serviceWith(repo);
    (service as any).gate = vi.fn(async () => ({ config: { ...defaultPilotConfig, projectIds: ['selected'] } }));
    await expect(service.resume('org', 'brand-1', 'run-1', new Date(Date.now() + 3600000).toISOString(), 'user'))
      .resolves.toEqual({ resumed: true });
    expect(repo.resume.mock.calls[0][3]).toBe('PREPARE');
    expect(repo.resume.mock.calls[0][4]).toBe(3);
  });
  it('refuses to resume a piece removed from the grant', async () => {
    const repo = { run: async () => uncertainRun, runSpends: async () => [], resume: vi.fn() };
    const service = serviceWith(repo);
    (service as any).gate = async () => ({ config: defaultPilotConfig });
    await expect(service.resume('org', 'brand-1', 'run-1', new Date(Date.now() + 3600000).toISOString(), 'user')).rejects.toThrow(/seleção/);
    expect(repo.resume).not.toHaveBeenCalled();
  });
  it('abandon is audited and terminal', async () => {
    const repo = {
      run: vi.fn(async () => uncertainRun),
      abandonRun: vi.fn(async () => ({ count: 1 })), event: vi.fn(async () => ({})),
    };
    await expect(serviceWith(repo).abandonRun('org', 'brand-1', 'run-1', 'conferido no provedor, não repetir', 'user'))
      .resolves.toEqual({ abandoned: true });
    expect(repo.event.mock.calls[0][1]).toBe('RUN_ABANDONED');
  });
});

describe('audit H5: tick dispatch claim', () => {
  it('dueRuns claims dispatch and only returns rows it actually claimed', async () => {
    const rows = [
      { id: 'run-1', organizationId: 'org-a', dispatchUntil: null },
      { id: 'run-2', organizationId: 'org-b', dispatchUntil: null },
    ];
    const updateMany = vi.fn()
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 }); // another tick claimed it first
    const repo = new PilotRepository({
      model: { pilotRun: { updateMany } },
      $queryRaw: vi.fn(async () => rows),
    } as any, {} as any);
    const due = await repo.dueRuns();
    expect(due).toHaveLength(1);
    expect(due[0]).toMatchObject({ id: 'run-1', organizationId: 'org-a' });
    expect(due[0].dispatchKey).toMatch(/^RUN:run-1:/);
    expect(updateMany.mock.calls[0][0].data.dispatchUntil).toBeInstanceOf(Date);
  });
});

describe('Pilot authorization boundaries', () => {
  it('preserves the original slot independently of the eventual Studio project', async () => {
    const createMany = vi.fn(async () => ({ count: 1 }));
    const repo = fakeRepo({
      $queryRaw: vi.fn(),
      pilotOperation: { findFirst: async () => ({ enabled: true, data: {} }) },
      pilotRun: { createMany },
    });
    const slot = 'strategy:op:2026-12-29:0';
    await repo.queue('org', 'op', 1, [{ id: slot, revision: 0 }], new Date(), 'DAILY');
    expect(createMany).toHaveBeenCalledWith(expect.objectContaining({
      skipDuplicates: true, data: [expect.objectContaining({ strategyKey: slot, projectId: null })],
    }));
  });

  it('never returns private config snapshots or settlement notes to readers', async () => {
    const repo = {
      policies: async () => [],
      workspace: async () => [{
        data: { ...defaultPilotConfig, name: 'Batch', projectIds: ['piece'] },
        runs: [{ config: { secret: 'private' }, leaseToken: 'private', spends: ['private'] }],
        events: [{ code: 'SPEND_RECONCILED', detail: { receipt: 'private' } }],
      }],
    };
    const service = new PilotService(repo as any, {} as any, {} as any,
      { getBrandOwnedStrict: async () => ({}) } as any,
      { getEffectivePermissions: async () => ({ permissions: ['media:read'] }) } as any,
      {} as any, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any);
    const workspace = await service.workspace('org', 'brand', 'reader');
    expect(JSON.stringify(workspace)).not.toContain('private');
  });
});
