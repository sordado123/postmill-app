import { describe, it, expect, vi } from 'vitest';
import { PaymentsService } from './payments.service';
import { PaymentsUnsupportedOperationError } from '@postmill-ai/provider-kernel';
import { TrialClaimRepository } from '@postmill-ai/nestjs-libraries/database/prisma/subscriptions/trial-claim.repository';

/**
 * Audit 2026-12-28, billing H1/H2/H4/H5 (top-10) + H7/H8 (remaining
 * highs): checkout serialization, capability-flag gates, cancel
 * idempotency / paid-time preservation, atomic trial-claim reservation,
 * and the terminal grace-expiry sweep. Adapters are faked; nothing
 * touches a vendor.
 */

const lockState = vi.hoisted(() => ({ held: new Map<string, string>() }));
vi.mock('@postmill-ai/nestjs-libraries/redis/redis-lock', () => ({
  acquireLockWithOwner: vi.fn(async (key: string) => {
    if (lockState.held.has(key)) return null;
    lockState.held.set(key, key);
    return key;
  }),
  renewLock: vi.fn(async () => true),
  releaseLock: vi.fn(async (key: string, owner: string) => {
    if (lockState.held.get(key) === owner) lockState.held.delete(key);
  }),
}));

const DAY = 24 * 60 * 60 * 1000;
const future = (days: number) => new Date(Date.now() + days * DAY);
const past = (days: number) => new Date(Date.now() - days * DAY);

function build(
  current: Record<string, any> | null,
  capabilityOverrides: Record<string, any> = {},
  options: Record<string, any> = {}
) {
  const org = {
    id: options.orgId || 'org-1',
    name: 'Org',
    paymentId: options.paymentId === undefined ? 'cus_1' : options.paymentId,
    paymentProvider: 'asaas',
    allowTrial: false,
  };
  const capability: Record<string, any> = {
    name: 'asaas',
    capabilities: {
      checkoutMode: 'hosted',
      portal: false,
      // Asaas until sandbox homologation: both flags OFF.
      proration: false,
      addons: false,
      refunds: true,
      promoCodes: false,
      trials: true,
      cardCheck: false,
      chargesHistory: true,
      periodEndCancel: false,
      planChange: false,
      resumeAfterCancel: true,
    },
    requiredEnvKeys: ['ASAAS_API_KEY', 'ASAAS_WEBHOOK_TOKEN'],
    isConfigured: () => true,
    publicConfig: () => ({}),
    receiveWebhook: vi.fn(),
    ensureCustomer: vi.fn().mockResolvedValue('cus_1'),
    createCheckout: vi.fn().mockResolvedValue({ kind: 'redirect', url: 'https://i/1' }),
    changePlan: vi.fn().mockResolvedValue({ kind: 'applied' }),
    previewProration: vi.fn().mockResolvedValue({ amountCents: 5000 }),
    setCancelAtPeriodEnd: vi.fn(),
    cancelNow: vi.fn().mockResolvedValue({ canceled: true }),
    cancelAddons: vi.fn().mockResolvedValue(undefined),
    ...capabilityOverrides,
  };
  const subscriptionService = {
    getSubscription: vi.fn().mockImplementation(async () => current),
    deleteSubscription: vi.fn().mockResolvedValue(undefined),
    updateCustomerId: vi.fn().mockResolvedValue(undefined),
    updateProviderSubscriptionRef: vi.fn().mockResolvedValue(undefined),
    setPendingTier: vi.fn().mockResolvedValue(undefined),
    clearPendingTier: vi.fn().mockResolvedValue(undefined),
    setPendingApproval: vi.fn().mockResolvedValue(undefined),
    clearPendingApproval: vi.fn().mockResolvedValue(undefined),
    setCancelAt: vi.fn().mockImplementation(async (_orgId: string, cancelAt: Date | null) => {
      if (current) current.cancelAt = cancelAt;
    }),
    findExpiredGraceSubscriptions: vi.fn().mockResolvedValue([]),
    checkSubscription: vi.fn().mockResolvedValue(false),
    endTrial: vi.fn().mockResolvedValue(undefined),
    createOrUpdateSubscription: vi.fn().mockResolvedValue({ ok: true }),
    modifySubscriptionByOrg: vi.fn().mockResolvedValue(undefined),
    findSubscriptionsMissingSchedule: vi.fn().mockResolvedValue([]),
    findReminderCandidates: vi.fn().mockResolvedValue([]),
    findLocalTrialCandidates: vi.fn().mockResolvedValue([]),
    markScheduleChecked: vi.fn().mockResolvedValue(undefined),
    updateSchedule: vi.fn().mockResolvedValue(undefined),
    markExpiryChecked: vi.fn().mockResolvedValue(undefined),
    ...(options.subscriptionOverrides || {}),
  };
  const organizationService = {
    getOrgById: vi.fn().mockResolvedValue(org),
    getOrgByCustomerId: vi.fn().mockResolvedValue(org),
    getTeam: vi.fn().mockResolvedValue(
      options.team || {
        users: [
          {
            user: { id: 'owner-1', email: 'owner@x.y', activated: true },
            roleRef: { key: 'owner', isSystem: true },
            disabled: false,
          },
        ],
      }
    ),
  };
  const config = {
    billingEnabled: () => true,
    defaultWebProvider: () => 'asaas',
    defaultNativeProvider: () => null,
    tryResolve: () => capability,
    resolve: () => capability,
    publicConfig: () => ({}),
  };
  const paymentEventRepository = {
    getGracePeriod: vi.fn().mockResolvedValue(null),
    setGracePeriod: vi.fn().mockResolvedValue(undefined),
    claim: vi.fn().mockResolvedValue(true),
    release: vi.fn().mockResolvedValue(undefined),
    ...(options.paymentEventOverrides || {}),
  };
  const notificationService = {
    notify: vi.fn().mockResolvedValue(undefined),
    notifySubscriptionCancellation: vi.fn().mockResolvedValue(undefined),
  };
  const trialClaims =
    options.trialClaims === null
      ? undefined
      : options.trialClaims || {
          reserve: vi.fn(async (hashes: string[]) => ({
            granted: true,
            reserved: hashes,
            claimedByOther: [],
          })),
          release: vi.fn().mockResolvedValue(undefined),
        };
  const service = new PaymentsService(
    subscriptionService as never,
    organizationService as never,
    { getUserById: vi.fn().mockResolvedValue({ id: 'user-1', email: 'u@x.y' }) } as never,
    { track: vi.fn() } as never,
    paymentEventRepository as never,
    {} as never,
    notificationService as never,
    { record: vi.fn().mockResolvedValue(undefined) } as never,
    config as never,
    trialClaims as never
  );
  return {
    service,
    capability,
    subscriptionService,
    org,
    paymentEventRepository,
    notificationService,
    trialClaims,
  };
}

const liveRow = (over: Record<string, any> = {}) => ({
  organizationId: 'org-1',
  provider: 'asaas',
  subscriptionTier: 'PRO',
  period: 'MONTHLY',
  isLifetime: false,
  identifier: 'purchase-1',
  providerSubscriptionRef: 'sub_1',
  cancelAt: null,
  trialEndsAt: null,
  currentPeriodEnd: future(15),
  gracePeriodEnd: null,
  deletedAt: null,
  pendingTier: null,
  pendingApprovalTier: null,
  ...over,
});

describe('H2: planChange/proration flags gate the service, not just the UI', () => {
  it('startCheckout plan change is refused while planChange is OFF', async () => {
    const { service, capability } = build(liveRow());
    await expect(
      service.startCheckout('hosted', undefined, 'org-1', 'user-1', {
        billing: 'TEAM',
        period: 'MONTHLY',
      } as never, false)
    ).rejects.toBeInstanceOf(PaymentsUnsupportedOperationError);
    expect(capability.changePlan).not.toHaveBeenCalled();
    expect(capability.createCheckout).not.toHaveBeenCalled();
  });

  it('changePlan downgrade is refused while planChange is OFF', async () => {
    const { service, capability } = build(liveRow());
    await expect(service.changePlan('org-1', 'user-1', 'STARTER')).rejects.toBeInstanceOf(
      PaymentsUnsupportedOperationError
    );
    expect(capability.changePlan).not.toHaveBeenCalled();
  });

  it('prorate preview is refused while proration is OFF', async () => {
    const { service, capability } = build(liveRow());
    await expect(
      service.prorate('org-1', { billing: 'TEAM', period: 'MONTHLY' } as never)
    ).rejects.toBeInstanceOf(PaymentsUnsupportedOperationError);
    expect(capability.previewProration).not.toHaveBeenCalled();
  });

  it('re-subscribing an expired row still reaches checkout (not a plan change)', async () => {
    const expired = liveRow({ cancelAt: past(10), currentPeriodEnd: past(10) });
    const { service, capability } = build(expired);
    await expect(
      service.startCheckout('hosted', undefined, 'org-1', 'user-1', {
        billing: 'TEAM',
        period: 'MONTHLY',
      } as never, false)
    ).resolves.toEqual({ url: 'https://i/1' });
    expect(capability.createCheckout).toHaveBeenCalledTimes(1);
    expect(capability.changePlan).not.toHaveBeenCalled();
  });
});

describe('H1: checkout is serialized per org', () => {
  it('two concurrent checkouts never run the vendor call at the same time', async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const createCheckout = vi.fn(async () => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 20));
      inFlight -= 1;
      return { kind: 'redirect', url: 'https://i/1' };
    });
    const { service } = build(null, { createCheckout });
    const body = { billing: 'PRO', period: 'MONTHLY' } as never;
    const [a, b] = await Promise.all([
      service.startCheckout('hosted', undefined, 'org-1', 'user-1', body, false),
      service.startCheckout('hosted', undefined, 'org-1', 'user-1', body, false),
    ]);
    expect(a).toEqual({ url: 'https://i/1' });
    expect(b).toEqual({ url: 'https://i/1' });
    expect(maxInFlight).toBe(1);
  });
});

describe('H4/H5: cancel is idempotent and paid time is preserved', () => {
  it('cancel writes cancelAt before the vendor call; a second cancel is a no-op', async () => {
    const current = liveRow();
    const order: string[] = [];
    const { service, capability, subscriptionService } = build(current);
    subscriptionService.setCancelAt.mockImplementation(
      async (_orgId: string, cancelAt: Date | null) => {
        order.push('setCancelAt');
        current.cancelAt = cancelAt;
      }
    );
    capability.setCancelAtPeriodEnd.mockImplementation(async () => {
      order.push('vendor');
      return { cancelAt: current.currentPeriodEnd, cancelAtPeriodEnd: true, canceledNow: false };
    });

    const first = await service.cancelAtPeriodEnd('org-1');
    expect(first.cancel_at).toEqual(current.currentPeriodEnd);
    // Pre-write first, so a SUBSCRIPTION_DELETED webhook delivered during
    // the vendor call already sees the future cancelAt.
    expect(order[0]).toBe('setCancelAt');
    expect(order).toContain('vendor');

    const second = await service.cancelAtPeriodEnd('org-1');
    expect(second.cancel_at).toEqual(current.currentPeriodEnd);
    expect(capability.setCancelAtPeriodEnd).toHaveBeenCalledTimes(1);
    expect(subscriptionService.deleteSubscription).not.toHaveBeenCalled();
  });

  it('a failed vendor cancel rolls the pre-written cancelAt back', async () => {
    const current = liveRow();
    const { service, capability } = build(current);
    capability.setCancelAtPeriodEnd.mockRejectedValue(new Error('vendor down'));
    await expect(service.cancelAtPeriodEnd('org-1')).rejects.toThrow('vendor down');
    expect(current.cancelAt).toBeNull();
  });

  it('canceledNow from the vendor does not drop paid time remaining on the row', async () => {
    const current = liveRow();
    const { service, capability, subscriptionService } = build(current);
    capability.setCancelAtPeriodEnd.mockResolvedValue({
      cancelAt: null,
      cancelAtPeriodEnd: false,
      canceledNow: true,
    });
    const result = await service.cancelAtPeriodEnd('org-1');
    expect(result.cancel_at).toEqual(current.currentPeriodEnd);
    expect(subscriptionService.deleteSubscription).not.toHaveBeenCalled();
    expect(current.cancelAt).toEqual(current.currentPeriodEnd);
  });

  it('SUBSCRIPTION_DELETED racing the cancel preserves access to the period end', async () => {
    const current = liveRow({ cancelAt: null });
    const { service, capability, subscriptionService } = build(current);
    const result = await service.applyEvent(
      'asaas',
      {
        type: 'subscription.canceled',
        customerRef: 'cus_1',
        providerSubscriptionRef: 'sub_1',
        identifier: 'purchase-1',
        preservePaidTime: true,
      },
      capability as never
    );
    expect(result).toEqual({ ok: true });
    expect(subscriptionService.deleteSubscription).not.toHaveBeenCalled();
    expect(current.cancelAt).toEqual(current.currentPeriodEnd);
  });

  it('SUBSCRIPTION_DELETED with no paid time left still tears down', async () => {
    const current = liveRow({
      cancelAt: null,
      currentPeriodEnd: past(2),
      gracePeriodEnd: future(3),
    });
    const { service, capability, subscriptionService } = build(current);
    const result = await service.applyEvent(
      'asaas',
      {
        type: 'subscription.canceled',
        customerRef: 'cus_1',
        providerSubscriptionRef: 'sub_1',
        identifier: 'purchase-1',
        preservePaidTime: true,
      },
      capability as never
    );
    expect(result).toEqual({ ok: true });
    expect(subscriptionService.deleteSubscription).toHaveBeenCalledTimes(1);
  });
});

describe('H7: trial claim is reserved atomically before the vendor checkout', () => {
  const body = { billing: 'PRO', period: 'MONTHLY' } as never;

  it('reserves before createCheckout and concedes the trial when granted', async () => {
    const order: string[] = [];
    const trialClaims = {
      reserve: vi.fn(async (hashes: string[]) => {
        order.push('reserve');
        return { granted: true, reserved: hashes, claimedByOther: [] };
      }),
      release: vi.fn().mockResolvedValue(undefined),
    };
    const createCheckout = vi.fn(async () => {
      order.push('vendor');
      return { kind: 'redirect', url: 'https://i/1' };
    });
    const { service } = build(null, { createCheckout }, { trialClaims });
    await service.startCheckout('hosted', undefined, 'org-1', 'user-1', body, true);
    expect(order).toEqual(['reserve', 'vendor']);
    expect(createCheckout).toHaveBeenCalledWith(
      expect.objectContaining({ allowTrial: true })
    );
    expect(trialClaims.release).not.toHaveBeenCalled();
  });

  it('a signal claimed by another org removes the trial, never the purchase', async () => {
    const trialClaims = {
      reserve: vi.fn().mockResolvedValue({
        granted: false,
        reserved: [],
        claimedByOther: ['h'],
      }),
      release: vi.fn().mockResolvedValue(undefined),
    };
    const { service, capability } = build(null, {}, { trialClaims });
    await expect(
      service.startCheckout('hosted', undefined, 'org-1', 'user-1', body, true)
    ).resolves.toEqual({ url: 'https://i/1' });
    expect(capability.createCheckout).toHaveBeenCalledWith(
      expect.objectContaining({ allowTrial: false })
    );
  });

  it('a failed reservation is not swallowed: no trial, paid checkout proceeds', async () => {
    const trialClaims = {
      reserve: vi.fn().mockRejectedValue(new Error('db down')),
      release: vi.fn().mockResolvedValue(undefined),
    };
    const { service, capability } = build(null, {}, { trialClaims });
    await expect(
      service.startCheckout('hosted', undefined, 'org-1', 'user-1', body, true)
    ).resolves.toEqual({ url: 'https://i/1' });
    expect(capability.createCheckout).toHaveBeenCalledWith(
      expect.objectContaining({ allowTrial: false })
    );
  });

  it('no claim store wired fails closed instead of granting an unrecorded trial', async () => {
    const { service, capability } = build(null, {}, { trialClaims: null });
    await service.startCheckout('hosted', undefined, 'org-1', 'user-1', body, true);
    expect(capability.createCheckout).toHaveBeenCalledWith(
      expect.objectContaining({ allowTrial: false })
    );
  });

  it('a vendor failure releases the reserved signals and rethrows', async () => {
    const trialClaims = {
      reserve: vi.fn(async (hashes: string[]) => ({
        granted: true,
        reserved: hashes,
        claimedByOther: [],
      })),
      release: vi.fn().mockResolvedValue(undefined),
    };
    const createCheckout = vi.fn().mockRejectedValue(new Error('vendor down'));
    const { service } = build(null, { createCheckout }, { trialClaims });
    await expect(
      service.startCheckout('hosted', undefined, 'org-1', 'user-1', body, true)
    ).rejects.toThrow('vendor down');
    expect(trialClaims.release).toHaveBeenCalledTimes(1);
    const [released, orgId] = trialClaims.release.mock.calls[0];
    expect(released).toHaveLength(1); // email signal
    expect(orgId).toBe('org-1');
  });

  it('two orgs racing the same email: exactly one checkout gets the trial', async () => {
    // Real repository over an in-memory table with unique-PK semantics;
    // the vendor call is slow, which is exactly the old race window.
    const rows = new Map<string, string>();
    const model = {
      findMany: vi.fn(async ({ where }: any) =>
        where.signalHash.in
          .filter((hash: string) => rows.has(hash))
          .map((signalHash: string) => ({
            signalHash,
            organizationId: rows.get(signalHash)!,
          }))
      ),
      createMany: vi.fn(async ({ data }: any) => {
        let count = 0;
        for (const row of data) {
          if (!rows.has(row.signalHash)) {
            rows.set(row.signalHash, row.organizationId);
            count += 1;
          }
        }
        return { count };
      }),
      deleteMany: vi.fn(async () => ({ count: 0 })),
    };
    const trialClaims = new TrialClaimRepository({
      model: { trialClaim: model },
    } as never);
    const slowCheckout = () =>
      vi.fn(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        return { kind: 'redirect', url: 'https://i/1' };
      });
    const a = build(null, { createCheckout: slowCheckout() }, { trialClaims, orgId: 'org-1' });
    const b = build(null, { createCheckout: slowCheckout() }, { trialClaims, orgId: 'org-2' });
    await Promise.all([
      a.service.startCheckout('hosted', undefined, 'org-1', 'user-1', body, true),
      b.service.startCheckout('hosted', undefined, 'org-2', 'user-1', body, true),
    ]);
    const trials = [a, b].map(
      ({ capability }) => capability.createCheckout.mock.calls[0][0].allowTrial
    );
    expect(trials.filter(Boolean)).toHaveLength(1);
    expect(rows.size).toBe(1);
  });
});

describe('H8: lapsed grace cancels at the vendor instead of charging forever', () => {
  const graceRow = (over: Record<string, any> = {}) =>
    liveRow({
      id: 'sub-row-1',
      gracePeriodEnd: past(1),
      currentPeriodEnd: past(6),
      organization: { id: 'org-1', paymentId: 'cus_1', paymentProvider: 'asaas' },
      ...over,
    });

  function buildGrace(
    capabilityOverrides: Record<string, any> = {},
    rowOverrides: Record<string, any> = {}
  ) {
    const row = graceRow(rowOverrides);
    return {
      row,
      ...build(row, capabilityOverrides, {
        subscriptionOverrides: {
          findExpiredGraceSubscriptions: vi.fn().mockResolvedValue([row]),
        },
      }),
    };
  }

  it('past_due at the vendor: cancels the subscription, tears down, notifies owners', async () => {
    const cancelSubscription = vi.fn().mockResolvedValue({ canceled: true });
    const fetchSubscriptionState = vi.fn().mockResolvedValue({
      status: 'past_due',
      providerSubscriptionRef: 'sub_1',
    });
    const { service, subscriptionService, notificationService } = buildGrace({
      cancelSubscription,
      fetchSubscriptionState,
    });
    await expect(service.expireGracePeriods()).resolves.toEqual({
      checked: 1,
      canceled: 1,
      recovered: 0,
      skipped: 0,
      failed: 0,
    });
    expect(cancelSubscription).toHaveBeenCalledWith('cus_1', 'sub_1');
    expect(subscriptionService.deleteSubscription).toHaveBeenCalledWith('cus_1', 'asaas');
    expect(notificationService.notify).toHaveBeenCalledWith(
      expect.objectContaining({
        title: expect.stringContaining('cancelada por falta de pagamento'),
        targetUserIds: ['owner-1'],
      })
    );
  });

  it('verified active at the vendor (missed recovery webhook): clears grace, never cancels', async () => {
    const cancelSubscription = vi.fn();
    const fetchSubscriptionState = vi.fn().mockResolvedValue({
      status: 'active',
      providerSubscriptionRef: 'sub_1',
    });
    const { service, subscriptionService, paymentEventRepository } = buildGrace({
      cancelSubscription,
      fetchSubscriptionState,
    });
    await expect(service.expireGracePeriods()).resolves.toMatchObject({
      canceled: 0,
      recovered: 1,
      failed: 0,
    });
    expect(cancelSubscription).not.toHaveBeenCalled();
    expect(paymentEventRepository.setGracePeriod).toHaveBeenCalledWith('cus_1', 'asaas', null);
    expect(subscriptionService.deleteSubscription).not.toHaveBeenCalled();
  });

  it('already terminal at the vendor: local teardown without a redundant cancel', async () => {
    const cancelSubscription = vi.fn();
    const cancelNow = vi.fn();
    const fetchSubscriptionState = vi.fn().mockResolvedValue(null);
    const { service, subscriptionService } = buildGrace({
      cancelSubscription,
      cancelNow,
      fetchSubscriptionState,
    });
    await expect(service.expireGracePeriods()).resolves.toMatchObject({
      canceled: 1,
      failed: 0,
    });
    expect(cancelSubscription).not.toHaveBeenCalled();
    expect(cancelNow).not.toHaveBeenCalled();
    expect(subscriptionService.deleteSubscription).toHaveBeenCalledTimes(1);
  });

  it('recovery between candidate query and sweep wins (marker already cleared)', async () => {
    const cancelSubscription = vi.fn();
    const row = graceRow();
    const { service } = build(
      { ...row, gracePeriodEnd: null },
      { cancelSubscription },
      {
        subscriptionOverrides: {
          findExpiredGraceSubscriptions: vi.fn().mockResolvedValue([row]),
        },
      }
    );
    await expect(service.expireGracePeriods()).resolves.toMatchObject({
      canceled: 0,
      skipped: 1,
      failed: 0,
    });
    expect(cancelSubscription).not.toHaveBeenCalled();
  });

  it('vendor cancel failure keeps the row for the next sweep, then succeeds', async () => {
    const cancelSubscription = vi
      .fn()
      .mockRejectedValueOnce(new Error('vendor down'))
      .mockResolvedValue({ canceled: true });
    const fetchSubscriptionState = vi.fn().mockResolvedValue({
      status: 'past_due',
      providerSubscriptionRef: 'sub_1',
    });
    const { service, subscriptionService } = buildGrace({
      cancelSubscription,
      fetchSubscriptionState,
    });
    await expect(service.expireGracePeriods()).resolves.toMatchObject({
      canceled: 0,
      failed: 1,
    });
    expect(subscriptionService.deleteSubscription).not.toHaveBeenCalled();
    await expect(service.expireGracePeriods()).resolves.toMatchObject({
      canceled: 1,
      failed: 0,
    });
    expect(subscriptionService.deleteSubscription).toHaveBeenCalledTimes(1);
  });

  it('live-state lookup failure retries next sweep instead of cancelling blind', async () => {
    const cancelSubscription = vi.fn();
    const fetchSubscriptionState = vi.fn().mockRejectedValue(new Error('vendor down'));
    const { service, subscriptionService } = buildGrace({
      cancelSubscription,
      fetchSubscriptionState,
    });
    await expect(service.expireGracePeriods()).resolves.toMatchObject({
      canceled: 0,
      failed: 1,
    });
    expect(cancelSubscription).not.toHaveBeenCalled();
    expect(subscriptionService.deleteSubscription).not.toHaveBeenCalled();
  });

  it('provider without server-side cancel: counted failed, row kept read-only', async () => {
    const { service, subscriptionService } = buildGrace({
      cancelSubscription: undefined,
      cancelNow: undefined,
      fetchSubscriptionState: undefined,
    });
    await expect(service.expireGracePeriods()).resolves.toMatchObject({
      canceled: 0,
      failed: 1,
    });
    expect(subscriptionService.deleteSubscription).not.toHaveBeenCalled();
  });

  it('falls back to cancelNow when there is no stored subscription ref', async () => {
    const cancelNow = vi.fn().mockResolvedValue({ canceled: true });
    const { service } = buildGrace(
      { cancelNow, fetchSubscriptionState: undefined },
      { providerSubscriptionRef: null }
    );
    await expect(service.expireGracePeriods()).resolves.toMatchObject({
      canceled: 1,
      failed: 0,
    });
    expect(cancelNow).toHaveBeenCalledWith('cus_1');
  });
});

describe('Mediums front A (billing M1/M2/M4/M6/M7/M8/M11/M12/M13/M14)', () => {
  it('M2: prorated payment does not commit a scheduled downgrade or clear grace', async () => {
    const current = liveRow({ pendingTier: 'STARTER', pendingPeriod: 'MONTHLY' });
    const { service, capability, subscriptionService, paymentEventRepository } =
      build(current);
    capability.commitPendingTier = vi.fn().mockResolvedValue(undefined);
    await service.applyEvent('asaas', {
      type: 'payment.succeeded',
      customerRef: 'cus_1',
      amountCents: 10000,
      currency: 'brl',
      isAddon: false,
      isProration: true,
      providerSubscriptionRef: 'sub_1',
      subscriptionStatus: 'active',
    } as never, capability as never);
    expect(capability.commitPendingTier).not.toHaveBeenCalled();
    expect(subscriptionService.modifySubscriptionByOrg).not.toHaveBeenCalled();
    expect(subscriptionService.clearPendingTier).not.toHaveBeenCalled();
    expect(paymentEventRepository.setGracePeriod).not.toHaveBeenCalled();
  });

  it('M1: deferred vendor write runs inside applyEvent', async () => {
    const current = liveRow();
    const { service, capability } = build(current);
    const deferredVendorWrite = vi.fn().mockResolvedValue(undefined);
    await service.applyEvent('asaas', {
      type: 'subscription.updated',
      customerRef: 'cus_1',
      isProration: true,
      deferredVendorWrite,
      state: {
        tier: 'TEAM', period: 'MONTHLY', status: 'active', identifier: 'purchase-1',
        providerSubscriptionRef: 'sub_1', isTrialing: false,
        pendingTier: 'STARTER', pendingPeriod: 'MONTHLY',
      },
    } as never, capability as never);
    expect(deferredVendorWrite).toHaveBeenCalledTimes(1);
  });

  it('M7: checkSubscription never applies a foreign pulled subscription', async () => {
    const foreign = {
      type: 'subscription.updated', customerRef: 'cus_other', orgIdHint: 'org-2',
      state: { tier: 'TEAM', period: 'MONTHLY', status: 'active', identifier: 'x', providerSubscriptionRef: 'sub_other', isTrialing: false },
    };
    const { service, capability, subscriptionService } = build(liveRow(), {
      pullSubscription: vi.fn().mockResolvedValue([foreign]),
      checkoutStatus: vi.fn().mockResolvedValue('pending'),
    });
    const status = await service.checkSubscription(
      { id: 'org-1', paymentId: 'cus_1', paymentProvider: 'asaas' } as never,
      'purchase-1',
      'sub_other'
    );
    expect(status).toBe(0);
    expect(subscriptionService.createOrUpdateSubscription).not.toHaveBeenCalled();
    // Unverified ref is not passed to checkoutStatus either.
    expect(capability.checkoutStatus).toHaveBeenCalledWith(
      expect.objectContaining({ providerRef: undefined })
    );
  });

  it('M8: ensureCustomer uses the owner email, not users[0]', async () => {
    const ensureCustomer = vi.fn().mockResolvedValue('cus_new');
    const { service } = build(null, { ensureCustomer }, {
      paymentId: null,
      team: {
        users: [
          { user: { id: 'm1', email: 'member@x.y', activated: true }, roleRef: { key: 'member', isSystem: true }, disabled: false },
          { user: { id: 'o1', email: 'owner@x.y', activated: true }, roleRef: { key: 'owner', isSystem: true }, disabled: false },
        ],
      },
    });
    await service.startCheckout('hosted', undefined, 'org-1', 'user-1', {
      billing: 'PRO', period: 'MONTHLY', payerName: 'Owner', taxId: '52998224725',
    } as never, false);
    expect(ensureCustomer).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'owner@x.y' })
    );
  });

  it('M11 resolved: yearly (10x) sells from launch in Organicat, no env gate', async () => {
    process.env.NEXT_PUBLIC_ORGANICAT_BR = 'true';
    delete process.env.NEXT_PUBLIC_ORGANICAT_YEARLY;
    try {
      const { service, capability } = build(null);
      await service.startCheckout('hosted', undefined, 'org-1', 'user-1', {
        billing: 'PRO', period: 'YEARLY',
      } as never, false);
      expect(capability.createCheckout).toHaveBeenCalledWith(
        expect.objectContaining({
          period: 'YEARLY',
          plan: expect.objectContaining({
            tier: 'PRO',
            monthlyCents: 14900,
            yearlyCents: 149000,
          }),
        })
      );
    } finally {
      delete process.env.NEXT_PUBLIC_ORGANICAT_BR;
    }
  });

  it('M14: invalid CPF/CNPJ error is pt-BR', async () => {
    const { service } = build(null, {}, { paymentId: null });
    await expect(
      service.startCheckout('hosted', undefined, 'org-1', 'user-1', {
        billing: 'PRO', period: 'MONTHLY', payerName: 'Owner', taxId: '11111111111',
      } as never, false)
    ).rejects.toThrow(/CPF\/CNPJ inválido/);
  });

  it('M6: finishTrial on a local trial is a no-op redirect signal', async () => {
    const local = liveRow({ provider: 'manual', trialEndsAt: future(5) });
    const { service, capability } = build(local);
    capability.finishTrial = vi.fn();
    await expect(
      service.finishTrial({ id: 'org-1', isTrailing: true } as never)
    ).resolves.toEqual({ localTrial: true });
    expect(capability.finishTrial).not.toHaveBeenCalled();
  });

  it('M6: local trial sweep reminds owners and clears expired isTrailing', async () => {
    const { service, subscriptionService, notificationService } = build(null);
    subscriptionService.findLocalTrialCandidates
      .mockResolvedValueOnce([
        { id: 's1', organizationId: 'org-1', trialEndsAt: future(2) },
        { id: 's2', organizationId: 'org-1', trialEndsAt: past(1) },
      ])
      .mockResolvedValue([]);
    const result = await service.sendUpcomingReminders(new Date());
    expect(result.reminded).toBe(1);
    expect(notificationService.notify).toHaveBeenCalledWith(
      expect.objectContaining({
        targetUserIds: ['owner-1'],
        title: expect.stringContaining('teste gratuito'),
      })
    );
    expect(subscriptionService.endTrial).toHaveBeenCalledWith('org-1');
  });

  it('M12: plan-change notice targets owners and dedupes by ledger claim', async () => {
    const current = liveRow();
    const { service, capability, notificationService, paymentEventRepository } =
      build(current);
    capability.capabilities.planChange = true;
    capability.changePlan.mockResolvedValue({ kind: 'pending', tier: 'STARTER' });
    await service.changePlan('org-1', 'user-1', 'STARTER');
    expect(notificationService.notify).toHaveBeenCalledWith(
      expect.objectContaining({ targetUserIds: ['owner-1'] })
    );
    paymentEventRepository.claim.mockResolvedValue(false);
    notificationService.notify.mockClear();
    await service.changePlan('org-1', 'user-1', 'STARTER');
    expect(notificationService.notify).not.toHaveBeenCalled();
  });

  it('M4: resume passes pending tier/trial and pending price in context', async () => {
    const current = liveRow({
      cancelAt: future(10),
      pendingTier: 'STARTER',
      pendingPeriod: 'MONTHLY',
      trialEndsAt: future(10),
    });
    const { service, capability } = build(current);
    capability.setCancelAtPeriodEnd.mockResolvedValue({
      cancelAt: null, cancelAtPeriodEnd: false, canceledNow: false,
      providerSubscriptionRef: 'sub_new',
    });
    await service.resumeSubscription('org-1');
    const context = capability.setCancelAtPeriodEnd.mock.calls[0][2];
    expect(context.pendingTier).toBe('STARTER');
    expect(context.amountCents).toBe(4900);
    expect(context.trialEndsAt).toEqual(current.trialEndsAt);
  });

  it('M13: getCharges passes the real charge status through', async () => {
    const { service } = build(liveRow(), {
      listCharges: vi.fn().mockResolvedValue([
        {
          id: 'pay_1', status: 'pending', amountCents: 14900, currency: 'brl',
          createdAt: new Date(), refunded: false, amountRefundedCents: 0,
        },
      ]),
    });
    const charges = await service.getCharges('org-1');
    expect(charges[0].status).toBe('pending');
  });
});
