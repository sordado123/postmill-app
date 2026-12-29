import { describe, expect, it, vi } from 'vitest';

vi.mock('../prisma.service', () => ({ PrismaRepository: class {}, PrismaTransaction: class {} }));

import { ResearchRepository, RESEARCH_OBSERVATION_CAP_PER_BRAND } from './research.repository';

// Audit 2026-12-28 channels M4: observations had no total cap and workspace
// lists truncated silently.
describe('ResearchRepository observation cap (M4)', () => {
  const row = (externalId: string) => ({
    externalId, title: 't', format: 'article', windowHours: 0,
    measuredAt: new Date('2026-12-01T00:00:00.000Z'),
  });

  function makeRepo({ existing = [] as any[], total = 0 } = {}) {
    const createMany = vi.fn(async ({ data }: any) => ({ count: data.length }));
    const tx = {
      $queryRaw: vi.fn(async () => []),
      researchSource: {
        findFirst: vi.fn(async () => ({ id: 'src1', permissionExpiresAt: null })),
      },
      researchObservation: {
        findMany: vi.fn(async () => existing),
        count: vi.fn(async () => total),
        createMany,
      },
    };
    const repo = new ResearchRepository(
      { model: {} } as any,
      { model: { $transaction: (work: any) => work(tx) } } as any,
    );
    return { repo, tx, createMany };
  }

  it('inserts fresh rows and reports duplicates separately', async () => {
    const { repo } = makeRepo({
      existing: [{ externalId: 'a', windowHours: 0, measuredAt: new Date('2026-12-01T00:00:00.000Z') }],
      total: 10,
    });
    const result = await repo.importObservations('org1', 'brand1', 'src1', [row('a'), row('b'), row('b')]);
    expect(result).toMatchObject({ inserted: 1, duplicates: 2, capped: 0, truncated: false, total: 11 });
  });

  it('refuses rows past the per-brand cap and flags truncation', async () => {
    const { repo, createMany } = makeRepo({ total: RESEARCH_OBSERVATION_CAP_PER_BRAND - 1 });
    const result = await repo.importObservations('org1', 'brand1', 'src1', [row('a'), row('b'), row('c')]);
    expect(result).toMatchObject({ inserted: 1, duplicates: 0, capped: 2, truncated: true });
    expect(createMany.mock.calls[0][0].data).toHaveLength(1);
  });

  it('a full brand re-importing known rows reads as duplicates, not capped', async () => {
    const { repo, createMany } = makeRepo({
      existing: [{ externalId: 'a', windowHours: 0, measuredAt: new Date('2026-12-01T00:00:00.000Z') }],
      total: RESEARCH_OBSERVATION_CAP_PER_BRAND,
    });
    const result = await repo.importObservations('org1', 'brand1', 'src1', [row('a')]);
    expect(result).toMatchObject({ inserted: 0, duplicates: 1, capped: 0, truncated: false });
    expect(createMany).not.toHaveBeenCalled();
  });

  it('B9: re-collecting the own library reactivates its disabled source', async () => {
    const update = vi.fn(async ({ data }: any) => ({ id: 'own1', ...data }));
    const tx = {
      $queryRaw: vi.fn(async () => []),
      researchSource: {
        findUnique: vi.fn(async () => ({ id: 'own1', enabled: false, authorized: false, rights: 'UNVERIFIED' })),
        update,
        count: vi.fn(async () => 1),
        create: vi.fn(),
      },
    };
    const repo = new ResearchRepository(
      { model: {} } as any,
      { model: { $transaction: (work: any) => work(tx) } } as any,
    );
    const result = await repo.createSource('org1', 'brand1', { kind: 'OWN', targetKey: 'own-library' });
    expect(update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ enabled: true, authorized: true, rights: 'OWNED' }),
    }));
    expect(result).toMatchObject({ enabled: true, authorized: true });
  });

  it('workspace returns exact totals behind the capped lists', async () => {
    const model = {
      researchSource: { findMany: vi.fn(async () => [{ id: 's1' }]), count: vi.fn(async () => 51) },
      researchObservation: { findMany: vi.fn(async () => []), count: vi.fn(async () => 900) },
      researchIdea: { findMany: vi.fn(async () => []), count: vi.fn(async () => 3) },
      researchStrategy: { findUnique: vi.fn(async () => null) },
      researchStrategySlot: { findMany: vi.fn(async () => []), count: vi.fn(async () => 400) },
    };
    const repo = new ResearchRepository({ model } as any, {} as any);
    const [, , , , , totals] = await repo.workspace('org1', 'brand1');
    expect(totals).toEqual({ sources: 51, observations: 900, ideas: 3, slots: 400 });
  });
});
