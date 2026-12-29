import { describe, expect, it, vi } from 'vitest';

vi.mock('../prisma.service', () => ({ PrismaRepository: class {} }));

import { CommerceRepository } from './commerce.repository';

// Audit 2026-12-28 item 7 (commerce H2): settled pilot costs must be scoped
// to the brand via PilotSpend → PilotRun → PilotOperation.brandId, never
// summed across the whole agency organization.
describe('CommerceRepository.settledCostsCents', () => {
  function makeRepo(aggregateResult: any) {
    const aggregate = vi.fn(async () => aggregateResult);
    const repo = new CommerceRepository({ model: { pilotSpend: { aggregate } } } as any);
    return { repo, aggregate };
  }

  it('filters by org, SETTLED status and the operation brand', async () => {
    const { repo, aggregate } = makeRepo({ _sum: { actualCents: 4321 }, _count: 3 });
    await expect(repo.settledCostsCents('org1', 'brandA')).resolves.toBe(4321);
    expect(aggregate).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        organizationId: 'org1', status: 'SETTLED',
        run: { operation: { organizationId: 'org1', brandId: 'brandA' } },
      },
    }));
  });

  it('returns null (sem dados) when the brand has no settled spend', async () => {
    const { repo } = makeRepo({ _sum: { actualCents: null }, _count: 0 });
    await expect(repo.settledCostsCents('org1', 'brandSemCusto')).resolves.toBeNull();
  });
});
