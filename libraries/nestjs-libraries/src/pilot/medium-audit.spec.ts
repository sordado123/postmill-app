import { describe, expect, it, vi } from 'vitest';
import { publicationOnce } from '../inngest/publication-once';
import { pilotConfigSchema, defaultPilotConfig } from '@postmill-ai/helpers/organicat/pilot';
import { PilotService, PilotHeldError } from './pilot.service';
import { ProductionRepository } from '../database/prisma/production/production.repository';
import { ResearchService } from '../research/research.service';

// Focused regressions for the MEDIUM audit findings (front B, 2026-12-28):
// channels M2/M3 and pilot M1/M5/M7. Mocked units only — no DB.
// (M1 reconcile + M6 health import chains break the borrowed env's module
// resolution; those paths are covered by the existing repository specs.)

describe('channels M2: publicationOnce reservation states', () => {
  const ledger = (reserved: any) => ({
    reserveDelivery: vi.fn().mockResolvedValue(reserved),
    finishDelivery: vi.fn(),
    markPublicationUnknown: vi.fn(),
  });
  it('a recently started reservation is in-flight, not unknown', async () => {
    const l = ledger({ acquired: false, status: 'started', result: null, updatedAt: new Date() });
    await expect(publicationOnce(l as any, 'org', { id: 'p1' }, 'post', undefined, async () => []))
      .rejects.toMatchObject({ name: 'PublicationInProgressError', retryable: true });
    expect(l.markPublicationUnknown).not.toHaveBeenCalled();
  });
  it('a stale started reservation still becomes unknown', async () => {
    const l = ledger({ acquired: false, status: 'started', result: null, updatedAt: new Date(Date.now() - 3600000) });
    const result = await publicationOnce(l as any, 'org', { id: 'p1' }, 'post', undefined, async () => []);
    expect(result[0].status).toBe('outcome_unknown');
    expect(l.markPublicationUnknown).toHaveBeenCalledOnce();
  });
  it('confirmed with a lost receipt is unknown, never null', async () => {
    const l = ledger({ acquired: false, status: 'confirmed', result: null, updatedAt: new Date() });
    const result = await publicationOnce(l as any, 'org', { id: 'p1' }, 'post', undefined, async () => []);
    expect(result[0].status).toBe('outcome_unknown');
    expect(l.markPublicationUnknown).toHaveBeenCalledOnce();
  });
});

describe('channels M3: research pauta approval/production gates', () => {
  const brand = { updatedAt: new Date('2026-12-28T12:00:00Z'), timezone: 'America/Sao_Paulo' };
  it('a stale pauta cannot be approved (no rejuvenation)', async () => {
    const svc: any = Object.create(ResearchService.prototype);
    svc.brands = { getBrandStrict: vi.fn().mockResolvedValue(brand) };
    svc.repo = { slot: vi.fn().mockResolvedValue({ id: 's1', contextRevision: '2026-12-01T00:00:00.000Z', observationIds: [] }), updateSlot: vi.fn() };
    await expect(svc.updateSlot('org', 'brand', 's1', { revision: 1, autoManaged: false, title: 't', hypothesis: 'h', pillar: 'p', status: 'APPROVED', pinned: false }))
      .rejects.toThrow(/revalidar/);
    expect(svc.repo.updateSlot).not.toHaveBeenCalled();
  });
  it('a PLANNED pauta cannot enter production', async () => {
    const svc: any = Object.create(ResearchService.prototype);
    svc.brands = { getBrandStrict: vi.fn().mockResolvedValue(brand) };
    svc.repo = { productionSlot: vi.fn().mockResolvedValue(null), slot: vi.fn().mockResolvedValue({ id: 's1', status: 'PLANNED' }) };
    await expect(svc.productionBrief('org', 'brand', 's1')).rejects.toThrow(/Aprove a pauta/);
  });
});

describe('pilot M1: sweep held vs hard failure', () => {
  const config = { ...defaultPilotConfig, name: 'Op', projectIds: ['p1'], triggers: ['DAILY'] };
  const make = (queueError: any) => {
    const svc: any = Object.create(PilotService.prototype);
    svc.repo = {
      operation: vi.fn().mockResolvedValue({ id: 'op1', organizationId: 'org', brandId: 'brand', revision: 3, createdById: 'u1', data: config }),
      setOperation: vi.fn().mockResolvedValue({ count: 1 }),
      event: vi.fn().mockResolvedValue({}),
    };
    svc.queue = vi.fn().mockRejectedValue(queueError);
    return svc;
  };
  it('policy-held keeps the routine enabled for the next slot', async () => {
    const svc = make(new PilotHeldError('pausada'));
    await svc.sweepOperation('org', 'op1');
    const data = svc.repo.setOperation.mock.calls[0][3];
    expect(data.enabled).toBeUndefined();
    expect(data.nextAt).toBeInstanceOf(Date);
    expect(svc.repo.event.mock.calls[0][1]).toBe('ROUTINE_HELD');
  });
  it('a hard 4xx failure disables the routine', async () => {
    const svc = make(Object.assign(new Error('destino'), { getStatus: () => 400 }));
    await svc.sweepOperation('org', 'op1');
    expect(svc.repo.setOperation.mock.calls[0][3]).toEqual({ enabled: false });
    expect(svc.repo.event.mock.calls[0][1]).toBe('ROUTINE_DISABLED');
  });
});

describe('pilot M5: production batch key payload conflict', () => {
  it('same key + different payload conflicts; same payload reuses', async () => {
    const repo: any = Object.create(ProductionRepository.prototype);
    const existing = [{ id: 'x1', batchIndex: 0, data: { title: 'A' }, sourceSlotId: null }];
    const tx = {
      $queryRaw: vi.fn().mockResolvedValue([]),
      productionProject: { findMany: vi.fn().mockResolvedValue(existing), count: vi.fn(), createMany: vi.fn() },
    };
    repo.transaction = { model: { $transaction: (fn: any) => fn(tx) } };
    await expect(repo.createBatch('org', 'brand', 'u1', 'key', [{ title: 'B' }])).rejects.toThrow(/outro conteúdo/);
    await expect(repo.createBatch('org', 'brand', 'u1', 'key', [{ title: 'A' }])).resolves.toEqual(existing);
  });
});

describe('pilot M7: destination settings bounds', () => {
  const base = { ...defaultPilotConfig, name: 'Op', projectIds: ['p1'] };
  it('rejects oversized/deep settings, accepts bounded ones', () => {
    const ok = pilotConfigSchema.safeParse({ ...base, destinations: [{ integrationId: 'c1', settings: { channel: 'geral' } }] });
    expect(ok.success).toBe(true);
    const big = pilotConfigSchema.safeParse({ ...base, destinations: [{ integrationId: 'c1', settings: { blob: 'x'.repeat(6000) } }] });
    expect(big.success).toBe(false);
    const deep: any = {}; let cursor = deep;
    for (let i = 0; i < 8; i++) { cursor.next = {}; cursor = cursor.next; }
    expect(pilotConfigSchema.safeParse({ ...base, destinations: [{ integrationId: 'c1', settings: deep }] }).success).toBe(false);
  });
});
