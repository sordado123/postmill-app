import { describe, expect, it, vi } from 'vitest';
import { createHash } from 'crypto';
import { AuthService } from '@postmill-ai/helpers/auth/auth.service';
import { CalendarShareService } from '../database/prisma/posts/calendar-share.service';
import { normalizeBusinessProfile } from '../brands/business-profile';
import { AnalyticsRepository } from '../database/prisma/analytics/analytics.repository';
import { PilotService } from './pilot.service';
import { defaultPilotConfig } from '@postmill-ai/helpers/organicat/pilot';

// Audit 2026-12-28 LOW findings, front B (channels/strategy + production/pilot).
describe('low audit B3/B4: calendar share token storage and expiry', () => {
  const future = () => new Date(Date.now() + 86400000);
  const share = (overrides: Record<string, unknown> = {}) => ({
    id: 'share-1', organizationId: 'org-1', scope: 'ALL', scopeKey: 'all',
    campaignId: null, brandId: null, token: 'secret-token', enabled: true,
    approvalsEnabled: true, expiresAt: future(), campaign: null, brand: null,
    organization: { pausedAt: null }, ...overrides,
  });
  const make = (repository: Record<string, any>) => new CalendarShareService(
    repository as any,
    { get: vi.fn() } as any,
    { getBrandOwnedStrict: vi.fn() } as any,
    { create: vi.fn() } as any,
  );

  it('rotates the link while enabled, storing only encrypted token + hash', async () => {
    const repository = {
      findShare: vi.fn().mockResolvedValue(share()),
      updateShare: vi.fn(async (_org: string, _key: string, data: any) => share({ ...data })),
    };
    const result = await make(repository).saveShare('org-1', { scope: 'ALL', enabled: true, rotateToken: true });
    const data = repository.updateShare.mock.calls[0][2];
    expect(data.token).toMatch(/^v2:/);
    expect(AuthService.fixedDecryption(data.token)).not.toBe('secret-token');
    expect(data.tokenHash).toBe(createHash('sha256').update(AuthService.fixedDecryption(data.token)).digest('hex'));
    expect(result.token).toBe(AuthService.fixedDecryption(data.token));
  });

  it('disabling an already-expired link via PUT does not throw on expiry', async () => {
    const expired = new Date(Date.now() - 86400000);
    const repository = {
      findShare: vi.fn().mockResolvedValue(share({ expiresAt: expired })),
      updateShare: vi.fn(async (_org: string, _key: string, data: any) => share({ ...data })),
    };
    const result = await make(repository).saveShare('org-1', { scope: 'ALL', enabled: false });
    expect(repository.updateShare.mock.calls[0][2]).toMatchObject({ enabled: false, expiresAt: expired });
    expect(result.enabled).toBe(false);
  });

  it('a disabled brand stops its public link from resolving', async () => {
    const repository = {
      findActiveByToken: vi.fn().mockResolvedValue(share({
        scope: 'BRAND', brandId: 'brand-1',
        brand: { id: 'brand-1', name: 'Marca', enabled: false },
      })),
      listPublicPosts: vi.fn(),
    };
    await expect(make(repository).getPublicCalendar('secret-token', '2026-12-07', '2026-12-08'))
      .rejects.toMatchObject({ status: 404 });
    expect(repository.listPublicPosts).not.toHaveBeenCalled();
  });
});

describe('low audit B8: business profile normalization', () => {
  it('drops unknown keys and trims strings', () => {
    const profile = normalizeBusinessProfile({
      audience: '  mães  ', positioning: 'x', callToAction: '', restrictions: 'y',
      products: [{ name: ' Kit ', description: ' d ', priceCents: 100, active: true, confirmed: true, injected: 'no' }],
      references: [{ title: ' t ', url: ' https://example.test ', notes: ' n ', extra: 1 }],
      somethingElse: 'drop me',
    } as any);
    expect(profile).toEqual({
      audience: 'mães', positioning: 'x', callToAction: '', restrictions: 'y',
      products: [{ name: 'Kit', description: 'd', priceCents: 100, active: true, confirmed: true }],
      references: [{ title: 't', url: 'https://example.test', notes: 'n' }],
    });
  });
});

describe('low audit B7: pilotMeasurements keeps the newest snapshots', () => {
  it('queries newest-first under the cap and returns ascending', async () => {
    const rows = [{ createdAt: new Date(3000) }, { createdAt: new Date(2000) }, { createdAt: new Date(1000) }];
    const findMany = vi.fn(async () => [...rows]);
    const repo = new AnalyticsRepository(
      {} as any, { model: { postAnalyticsSnapshot: { findMany } } } as any,
      {} as any, {} as any, {} as any, {} as any,
    );
    const result = await repo.pilotMeasurements('org-1', ['p1'], 'views');
    expect(findMany.mock.calls[0][0].orderBy).toEqual([{ createdAt: 'desc' }, { id: 'desc' }]);
    expect(result.map(r => r.createdAt.getTime())).toEqual([1000, 2000, 3000]);
  });
});

describe('low audit L1: pilot super-admin and activation', () => {
  const makePilot = (users: any, repo: any = {}) => new PilotService(
    repo, {} as any, {} as any, {} as any,
    { getEffectivePermissions: vi.fn(async () => null) } as any,
    {} as any, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any,
    users,
  );

  it('a super-admin without org role permissions passes permission()', async () => {
    const service = makePilot({ getUserById: vi.fn(async () => ({ id: 'u1', isSuperAdmin: true })) });
    await expect(service.permission('org-1', 'u1', 'brands', 'update')).resolves.toBeUndefined();
    const plain = makePilot({ getUserById: vi.fn(async () => ({ id: 'u2', isSuperAdmin: false })) });
    await expect(plain.permission('org-1', 'u2', 'brands', 'update')).rejects.toMatchObject({ status: 403 });
  });

  it('enable does not require a previously persisted simulatedHash', async () => {
    const repo = {
      setOperation: vi.fn(async () => ({ count: 1 })),
      event: vi.fn(async () => ({})),
    };
    const service = makePilot(undefined, repo) as any;
    service.operation = vi.fn(async () => ({
      id: 'op-1', brandId: 'brand-1', createdById: 'u1', revision: 2,
      simulatedHash: 'stale-hash-from-an-earlier-simulation',
      data: { ...defaultPilotConfig, name: 'Rotina', projectIds: ['project-1'], timezone: 'America/Sao_Paulo', hour: 9, minute: 0 },
    }));
    service.gate = vi.fn(async () => ({}));
    service.simulate = vi.fn(async () => ({ fingerprint: 'fresh-fingerprint' }));
    const previous = process.env.USE_INNGEST;
    process.env.USE_INNGEST = 'true';
    try {
      await expect(service.enable('org-1', 'brand-1', 'op-1', 2, 'fresh-fingerprint', true, 'u1'))
        .resolves.toEqual({ enabled: true });
    } finally {
      if (previous === undefined) delete process.env.USE_INNGEST;
      else process.env.USE_INNGEST = previous;
    }
  });
});
