import 'reflect-metadata';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Reflector } from '@nestjs/core';

// The import graph reaches image-to-pdf (LinkedIn provider) -> pdfkit ->
// fontkit, whose build imports applyDecoratedDescriptor from @swc/helpers
// (removed in the hoisted 0.5.x). PDF rendering is not under test here.
vi.mock('image-to-pdf', () => ({ default: vi.fn() }));
import { AsaasPaymentsAdapter } from '@postmill-ai/provider-asaas';
import {
  isOrgReadOnly,
  isSubscriptionLive,
} from '@postmill-ai/nestjs-libraries/database/prisma/subscriptions/subscription.liveness';
import { GRACE_PERIOD_DAYS } from '@postmill-ai/nestjs-libraries/database/prisma/subscriptions/pricing';
import { PoliciesGuard } from './permissions.guard';
import { PermissionsService } from './permissions.service';
import { SubscriptionException } from './permission.exception.class';

/**
 * Organicat F1-09/F1-10 e2e-style lifecycle with a mocked Asaas and a fake
 * clock. The real adapter translates webhooks and drives cancel/resume;
 * the real PoliciesGuard + liveness rule decide read-only. The local row
 * transitions below mirror PaymentsService.applyEvent semantics (grace set
 * on past_due, cleared on a confirmed active payment, cancelAt kept until
 * the expiry sweep, preservePaidTime keeps paid access) — applyEvent
 * itself is covered by payments.service.spec.ts, which does not load in
 * the borrowed test environment (known limit, see organicat/FASE-1.md).
 */

const DAY = 24 * 60 * 60 * 1000;
const MARKER = 'organicat|org:org-1|id:purchase-1|tier:PRO|period:MONTHLY';

interface LocalRow {
  gracePeriodEnd: Date | null;
  cancelAt: Date | null;
  deletedAt: Date | null;
  providerSubscriptionRef: string;
}

function mockAsaas(state: { subscription: Record<string, unknown> }) {
  const calls: Array<{ url: string; method: string; body?: any }> = [];
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method || 'GET';
    calls.push({
      url: String(url),
      method,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    const u = String(url);
    if (method === 'GET' && u.includes('/subscriptions?customer=')) {
      return new Response(
        JSON.stringify({ data: [state.subscription], hasMore: false }),
        { status: 200 }
      );
    }
    if (method === 'GET' && u.includes('/subscriptions/sub_')) {
      return new Response(JSON.stringify(state.subscription), { status: 200 });
    }
    if (method === 'DELETE') {
      state.subscription = {
        ...state.subscription,
        deleted: true,
        status: 'INACTIVE',
      };
      return new Response(JSON.stringify({ deleted: true }), { status: 200 });
    }
    if (method === 'POST' && u.endsWith('/subscriptions')) {
      const body = JSON.parse(String(init?.body));
      state.subscription = {
        id: 'sub_new',
        customer: 'cus_123',
        status: 'ACTIVE',
        value: body.value,
        nextDueDate: body.nextDueDate,
        externalReference: body.externalReference,
      };
      return new Response(JSON.stringify(state.subscription), { status: 200 });
    }
    return new Response(JSON.stringify({}), { status: 404 });
  });
  return { fetch: fetch as never, calls };
}

function webhook(adapter: AsaasPaymentsAdapter, payload: unknown) {
  return adapter.receiveWebhook({
    rawBody: Buffer.from(JSON.stringify(payload)),
    headers: { 'asaas-access-token': 'webhook-secret' },
    query: {},
  });
}

function guardFor(row: () => LocalRow | null) {
  const reflector = new Reflector();
  const permissions = {
    check: vi.fn(),
    isReadOnly: vi.fn(async () => isOrgReadOnly(row())),
  };
  return new PoliciesGuard(
    reflector,
    permissions as unknown as PermissionsService
  );
}

function ctx(method: string, path: string) {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => ({
        method,
        path,
        org: { id: 'org-1', createdAt: new Date() },
      }),
    }),
  } as never;
}

describe('Organicat billing lifecycle (F1-09/F1-10)', () => {
  beforeEach(() => {
    process.env.ASAAS_API_KEY = 'test-api-key';
    process.env.ASAAS_WEBHOOK_TOKEN = 'webhook-secret';
    process.env.ASAAS_ENV = 'sandbox';
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-01-01T12:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    delete process.env.ASAAS_API_KEY;
    delete process.env.ASAAS_WEBHOOK_TOKEN;
    delete process.env.ASAAS_ENV;
  });

  it('trial → paid → overdue → grace → blocked → paid → restored', async () => {
    const trialEnds = new Date(Date.now() + 14 * DAY);
    const vendor = {
      subscription: {
        id: 'sub_123',
        customer: 'cus_123',
        status: 'ACTIVE',
        value: 149,
        nextDueDate: trialEnds.toISOString().slice(0, 10),
        externalReference: `${MARKER}|trial:${trialEnds.toISOString()}`,
      } as Record<string, unknown>,
    };
    const { fetch } = mockAsaas(vendor);
    const adapter = new AsaasPaymentsAdapter(fetch);
    let row: LocalRow | null = {
      gracePeriodEnd: null,
      cancelAt: null,
      deletedAt: null,
      providerSubscriptionRef: 'sub_123',
    };
    const guard = guardFor(() => row);

    // Trial: PAYMENT_CREATED activates trialing; mutations allowed.
    const created = await webhook(adapter, {
      id: 'evt_trial',
      event: 'PAYMENT_CREATED',
      payment: { id: 'pay_1', customer: 'cus_123', subscription: 'sub_123', value: 149, status: 'PENDING' },
    });
    expect(created.events[0]).toMatchObject({
      type: 'subscription.activated',
      state: { status: 'trialing' },
    });
    await expect(guard.canActivate(ctx('POST', '/posts'))).resolves.toBe(true);

    // Trial ends unpaid: overdue opens the 5-day grace; still allowed.
    vi.setSystemTime(trialEnds.getTime() + DAY);
    const overdue = await webhook(adapter, {
      id: 'evt_overdue',
      event: 'PAYMENT_OVERDUE',
      payment: { id: 'pay_1', customer: 'cus_123', subscription: 'sub_123', value: 149, status: 'OVERDUE', externalReference: MARKER },
    });
    expect(overdue.events).toEqual([
      { type: 'subscription.past_due', customerRef: 'cus_123', providerSubscriptionRef: 'sub_123' },
    ]);
    row = { ...row, gracePeriodEnd: new Date(Date.now() + GRACE_PERIOD_DAYS * DAY) };
    expect(isSubscriptionLive(row)).toBe(true);
    await expect(guard.canActivate(ctx('POST', '/posts'))).resolves.toBe(true);

    // Duplicate overdue (same evt id) is the ledger dedupe key; a second
    // distinct overdue must not re-arm grace (orchestrator keeps the
    // original marker) — the window below is the original one.
    const graceEnd = row.gracePeriodEnd!;
    vi.setSystemTime(graceEnd.getTime() + 1);
    expect(isOrgReadOnly(row)).toBe(true);
    await expect(guard.canActivate(ctx('POST', '/posts'))).rejects.toBeInstanceOf(
      SubscriptionException
    );
    await expect(guard.canActivate(ctx('POST', '/autopost'))).rejects.toBeInstanceOf(
      SubscriptionException
    );
    // Reads, export and billing stay open while blocked.
    await expect(guard.canActivate(ctx('GET', '/posts'))).resolves.toBe(true);
    await expect(
      guard.canActivate(ctx('POST', '/org-portability/exports'))
    ).resolves.toBe(true);
    await expect(guard.canActivate(ctx('POST', '/billing/subscribe'))).resolves.toBe(true);

    // Paying after grace restores: confirmed active clears the marker.
    vendor.subscription = {
      ...vendor.subscription,
      externalReference: MARKER,
      nextDueDate: new Date(Date.now() + 30 * DAY).toISOString().slice(0, 10),
    };
    const confirmed = await webhook(adapter, {
      id: 'evt_paid_late',
      event: 'PAYMENT_CONFIRMED',
      payment: { id: 'pay_1', customer: 'cus_123', subscription: 'sub_123', value: 149, status: 'CONFIRMED', externalReference: MARKER },
    });
    expect(confirmed.events).toContainEqual(
      expect.objectContaining({ type: 'payment.succeeded', subscriptionStatus: 'active' })
    );
    row = { ...row, gracePeriodEnd: null };
    expect(isOrgReadOnly(row)).toBe(false);
    await expect(guard.canActivate(ctx('POST', '/posts'))).resolves.toBe(true);
  });

  it('cancel → access till period end (deleted webhook cannot tear down early) → blocked', async () => {
    const periodEnd = new Date(Date.now() + 20 * DAY);
    const vendor = {
      subscription: {
        id: 'sub_123',
        customer: 'cus_123',
        status: 'ACTIVE',
        value: 149,
        nextDueDate: periodEnd.toISOString().slice(0, 10),
        externalReference: MARKER,
      } as Record<string, unknown>,
    };
    const { fetch } = mockAsaas(vendor);
    const adapter = new AsaasPaymentsAdapter(fetch);
    let row: LocalRow | null = {
      gracePeriodEnd: null,
      cancelAt: null,
      deletedAt: null,
      providerSubscriptionRef: 'sub_123',
    };
    const guard = guardFor(() => row);

    const result = await adapter.setCancelAtPeriodEnd('cus_123', true);
    expect(result.canceledNow).toBe(false);
    row = { ...row, cancelAt: result.cancelAt };
    expect(row.cancelAt?.toISOString().slice(0, 10)).toBe(
      periodEnd.toISOString().slice(0, 10)
    );

    // The vendor deletion webhook arrives right after; preservePaidTime +
    // future cancelAt keep access (orchestrator semantics).
    const deleted = await webhook(adapter, {
      id: 'evt_deleted',
      event: 'SUBSCRIPTION_DELETED',
      subscription: { ...vendor.subscription },
    });
    expect(deleted.events[0]).toMatchObject({
      type: 'subscription.canceled',
      preservePaidTime: true,
    });
    await expect(guard.canActivate(ctx('POST', '/posts'))).resolves.toBe(true);

    // Period end + slack passes: read-only, data still readable/exportable.
    vi.setSystemTime(periodEnd.getTime() + 2 * DAY);
    expect(isOrgReadOnly(row)).toBe(true);
    await expect(guard.canActivate(ctx('POST', '/posts'))).rejects.toBeInstanceOf(
      SubscriptionException
    );
    await expect(guard.canActivate(ctx('GET', '/posts'))).resolves.toBe(true);
    await expect(
      guard.canActivate(ctx('POST', '/org-portability/exports'))
    ).resolves.toBe(true);
  });

  it('cancel → undo recreates the vendor subscription and clears the scheduled end', async () => {
    const periodEnd = new Date(Date.now() + 20 * DAY);
    const vendor = {
      subscription: {
        id: 'sub_123',
        customer: 'cus_123',
        status: 'ACTIVE',
        value: 149,
        nextDueDate: periodEnd.toISOString().slice(0, 10),
        externalReference: MARKER,
      } as Record<string, unknown>,
    };
    const { fetch, calls } = mockAsaas(vendor);
    const adapter = new AsaasPaymentsAdapter(fetch);
    let row: LocalRow | null = {
      gracePeriodEnd: null,
      cancelAt: null,
      deletedAt: null,
      providerSubscriptionRef: 'sub_123',
    };
    const guard = guardFor(() => row);

    const cancelled = await adapter.setCancelAtPeriodEnd('cus_123', true);
    row = { ...row, cancelAt: cancelled.cancelAt };

    const resumed = await adapter.setCancelAtPeriodEnd('cus_123', false, {
      orgId: 'org-1',
      tier: 'PRO',
      period: 'MONTHLY',
      amountCents: 14900,
      nextDueDate: row.cancelAt!,
      identifier: 'purchase-1',
    });
    expect(resumed.cancelAt).toBeNull();
    expect(resumed.providerSubscriptionRef).toBe('sub_new');
    const create = calls.find((c) => c.method === 'POST')!;
    expect(create.body.nextDueDate).toBe(periodEnd.toISOString().slice(0, 10));
    expect(create.body.externalReference).toBe(MARKER);

    // Orchestrator persists the new ref and clears cancelAt.
    row = { ...row, cancelAt: null, providerSubscriptionRef: 'sub_new' };
    vi.setSystemTime(periodEnd.getTime() + 2 * DAY);
    expect(isOrgReadOnly(row)).toBe(false);
    await expect(guard.canActivate(ctx('POST', '/posts'))).resolves.toBe(true);
  });
});
