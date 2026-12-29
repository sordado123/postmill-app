import { describe, it, expect, vi, beforeEach } from 'vitest';

// A4 (audit 2026-12-28): in the Organicat deployment every signup used to
// take the global first-registration advisory lock, serializing ALL
// registrations. Only the empty-instance bootstrap exception needs that
// lock; a normal Organicat signup only needs the per-signal trial lock.
// organicatBR is a module-level const read from env at import time, so pin
// it true for this file (the sibling spec covers the non-Organicat path).
vi.mock('../subscriptions/pricing', async (importOriginal) => {
  const original = await importOriginal<
    typeof import('../subscriptions/pricing')
  >();
  return { ...original, organicatBR: true };
});

import { OrganizationRepository } from './organization.repository';
import { trialSignalHash } from '../subscriptions/trial-claim.repository';

describe('OrganizationRepository.createOrgAndUser — Organicat signup locks (A4)', () => {
  const body = {
    company: 'Acme',
    email: 'New+promo@Gmail.com',
    password: 'secret-password',
    provider: 'LOCAL' as const,
  };

  let txQueryRaw: ReturnType<typeof vi.fn>;
  let orgCreate: ReturnType<typeof vi.fn>;
  let orgCount: ReturnType<typeof vi.fn>;
  let trialClaimFindUnique: ReturnType<typeof vi.fn>;
  let trialClaimCreate: ReturnType<typeof vi.fn>;
  let repository: OrganizationRepository;

  // Advisory-lock keys are the interpolated values of the $queryRaw
  // tagged-template calls, in acquisition order.
  const lockKeys = () =>
    txQueryRaw.mock.calls.map((call) => call[1] as string);

  beforeEach(() => {
    process.env.TRIAL_SIGNAL_SALT = 'test-salt-at-least-16-chars';
    txQueryRaw = vi.fn().mockResolvedValue([{ pg_advisory_xact_lock: '' }]);
    orgCreate = vi.fn().mockResolvedValue({ id: 'org-1', users: [] });
    orgCount = vi.fn().mockResolvedValue(0);
    trialClaimFindUnique = vi.fn().mockResolvedValue(null);
    trialClaimCreate = vi.fn().mockResolvedValue({});

    const tx = {
      $queryRaw: txQueryRaw,
      organization: { create: orgCreate, count: orgCount },
      trialClaim: {
        findUnique: trialClaimFindUnique,
        create: trialClaimCreate,
      },
    };
    const wrap = (model: any) => ({ model });
    repository = new OrganizationRepository(
      wrap({ organization: { create: orgCreate, count: orgCount } }) as any,
      wrap({}) as any,
      wrap({}) as any,
      wrap({}) as any,
      wrap({
        appRole: {
          findFirst: vi
            .fn()
            .mockResolvedValue({ id: 'role-owner', key: 'owner' }),
        },
      }) as any,
      wrap({
        $transaction: vi.fn((callback: any) => callback(tx)),
      }) as any
    );
  });

  it('normal signup takes ONLY the per-signal trial lock, never the global bootstrap lock', async () => {
    await repository.createOrgAndUser(body, false, 'ip', 'ua');

    expect(lockKeys()).toEqual([trialSignalHash('email', body.email)]);
    expect(lockKeys()).not.toContain('postmill:first-registration');
    expect(orgCount).not.toHaveBeenCalled();
    expect(orgCreate).toHaveBeenCalledTimes(1);
    // Trial claim is still recorded atomically in the same transaction.
    expect(trialClaimCreate).toHaveBeenCalledWith({
      data: {
        signalHash: trialSignalHash('email', body.email),
        organizationId: 'org-1',
      },
    });
  });

  it('different emails take different locks (signups proceed in parallel)', async () => {
    await repository.createOrgAndUser(body, false, 'ip', 'ua');
    await repository.createOrgAndUser(
      { ...body, email: 'other@example.com' },
      false,
      'ip',
      'ua'
    );

    const keys = lockKeys();
    expect(keys).toHaveLength(2);
    expect(keys[0]).not.toBe(keys[1]);
  });

  it('same normalized email (+tag/case variant) takes the same lock and gets no second trial', async () => {
    trialClaimFindUnique.mockResolvedValue({ signalHash: 'used' });

    await repository.createOrgAndUser(
      { ...body, email: 'new@gmail.com' },
      false,
      'ip',
      'ua'
    );

    expect(lockKeys()).toEqual([trialSignalHash('email', body.email)]);
    const data = orgCreate.mock.calls[0][0].data;
    expect(data.subscription).toBeUndefined();
    expect(data.isTrailing).toBe(false);
    expect(trialClaimCreate).not.toHaveBeenCalled();
  });

  it('bootstrap exception still takes the global lock first, then the signal lock', async () => {
    await repository.createOrgAndUser(body, false, 'ip', 'ua', {
      enforceBootstrapLimit: true,
    });

    expect(lockKeys()).toEqual([
      'postmill:first-registration',
      trialSignalHash('email', body.email),
    ]);
    expect(orgCount).toHaveBeenCalledTimes(1);
    expect(orgCreate).toHaveBeenCalledTimes(1);
  });

  it('bootstrap exception still refuses when a tenant already exists', async () => {
    orgCount.mockResolvedValue(1);

    await expect(
      repository.createOrgAndUser(body, false, 'ip', 'ua', {
        enforceBootstrapLimit: true,
      })
    ).rejects.toThrow('Registration is disabled');
    expect(lockKeys()).toEqual(['postmill:first-registration']);
    expect(orgCreate).not.toHaveBeenCalled();
  });
});
