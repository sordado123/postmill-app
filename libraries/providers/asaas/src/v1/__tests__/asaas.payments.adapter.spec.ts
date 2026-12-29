import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PaymentsWebhookVerificationError } from '@postmill-ai/provider-kernel';
import { AsaasPaymentsAdapter } from '../payments.adapter';

type Route = { method: string; match: string; status?: number; body: unknown };

function mockFetch(routes: Route[]) {
  const calls: Array<{ url: string; method: string; headers: Record<string, string>; body?: unknown }> = [];
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method || 'GET';
    calls.push({
      url: String(url),
      method,
      headers: (init?.headers || {}) as Record<string, string>,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    const route = routes.find((r) => r.method === method && String(url).includes(r.match));
    if (!route) {
      return new Response(JSON.stringify({ errors: [{ description: 'not mocked' }] }), { status: 404 });
    }
    return new Response(JSON.stringify(route.body), { status: route.status || 200 });
  });
  return { fetch: fetch as never, calls };
}

const MARKER = 'organicat|org:org-1|id:purchase-1|tier:PRO|period:MONTHLY';
const SUBSCRIPTION = {
  id: 'sub_123',
  customer: 'cus_123',
  billingType: 'UNDEFINED',
  cycle: 'MONTHLY',
  value: 149,
  nextDueDate: '2027-01-26',
  description: 'Organicat PRO MONTHLY',
  status: 'ACTIVE',
  externalReference: MARKER,
};

function webhook(adapter: AsaasPaymentsAdapter, payload: unknown, token = 'webhook-secret') {
  return adapter.receiveWebhook({
    rawBody: Buffer.from(JSON.stringify(payload)),
    headers: { 'asaas-access-token': token },
    query: {},
  });
}

describe('AsaasPaymentsAdapter', () => {
  beforeEach(() => {
    process.env.ASAAS_API_KEY = 'test-api-key';
    process.env.ASAAS_WEBHOOK_TOKEN = 'webhook-secret';
    process.env.ASAAS_ENV = 'sandbox';
  });
  afterEach(() => {
    delete process.env.ASAAS_API_KEY;
    delete process.env.ASAAS_WEBHOOK_TOKEN;
    delete process.env.ASAAS_ENV;
  });

  it('isConfigured/publicConfig expose no secret', () => {
    const { fetch } = mockFetch([]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    expect(adapter.isConfigured()).toBe(true);
    const config = adapter.publicConfig();
    expect(config.providerId).toBe('asaas');
    expect(config.checkoutMode).toBe('hosted');
    expect(config.publicKey).toBeUndefined();
    expect(JSON.stringify(config)).not.toContain('test-api-key');
  });

  it('ensureCustomer validates and returns the existing ref (audit M8)', async () => {
    const { fetch, calls } = mockFetch([
      { method: 'GET', match: '/customers/cus_9', body: { id: 'cus_9', deleted: false } },
    ]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    await expect(
      adapter.ensureCustomer({ orgId: 'org-1', orgName: 'Org', email: 'a@b.c', existingRef: 'cus_9' }),
    ).resolves.toBe('cus_9');
    expect(calls).toHaveLength(1);
  });

  it('ensureCustomer finds the customer by externalReference = orgId', async () => {
    const { fetch, calls } = mockFetch([
      { method: 'GET', match: '/customers?externalReference=org-1', body: { data: [{ id: 'cus_123' }], hasMore: false } },
    ]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    await expect(
      adapter.ensureCustomer({ orgId: 'org-1', orgName: 'Org', email: 'a@b.c', existingRef: null }),
    ).resolves.toBe('cus_123');
    expect(calls[0].url).toContain('api-sandbox.asaas.com/v3');
    expect(calls[0].headers.access_token).toBe('test-api-key');
    expect(calls[0].headers['User-Agent']).toBeTruthy();
  });

  it('ensureCustomer refuses to fabricate a customer without CPF/CNPJ', async () => {
    const { fetch } = mockFetch([
      { method: 'GET', match: '/customers?', body: { data: [], hasMore: false } },
    ]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    await expect(
      adapter.ensureCustomer({ orgId: 'org-1', orgName: 'Org', email: 'a@b.c', existingRef: null }),
    ).rejects.toThrow(/CPF\/CNPJ/);
  });

  it('ensureCustomer creates the customer with CPF/CNPJ when absent', async () => {
    const { fetch, calls } = mockFetch([
      { method: 'GET', match: '/customers?', body: { data: [], hasMore: false } },
      { method: 'POST', match: '/customers', body: { id: 'cus_new' } },
    ]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    await expect(
      adapter.ensureCustomer({
        orgId: 'org-1', orgName: 'Org', email: 'a@b.c', existingRef: null,
        payerName: 'Maria Silva', taxId: '52998224725',
      }),
    ).resolves.toBe('cus_new');
    const create = calls.find((c) => c.method === 'POST')!;
    expect(create.body).toMatchObject({
      name: 'Maria Silva', cpfCnpj: '52998224725', externalReference: 'org-1',
    });
  });

  it('createCheckout creates an UNDEFINED-billing subscription and redirects to the invoice', async () => {
    const { fetch, calls } = mockFetch([
      { method: 'GET', match: '/subscriptions?customer=cus_123', body: { data: [], hasMore: false } },
      { method: 'POST', match: '/subscriptions', body: SUBSCRIPTION },
      {
        method: 'GET',
        match: '/subscriptions/sub_123/payments',
        body: { data: [{ id: 'pay_1', invoiceUrl: 'https://sandbox.asaas.com/i/pay_1' }], hasMore: false },
      },
    ]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    const result = await adapter.createCheckout({
      customerRef: 'cus_123',
      orgId: 'org-1',
      userId: 'user-1',
      email: 'a@b.c',
      plan: { tier: 'PRO', monthlyCents: 14900, yearlyCents: 149000, currency: 'brl' },
      period: 'MONTHLY',
      allowTrial: false,
      identifier: 'purchase-1',
      metadata: {},
      returnUrls: { success: 'https://app/success', cancel: 'https://app/cancel' },
      mode: 'hosted',
    });
    expect(result).toEqual({ kind: 'redirect', url: 'https://sandbox.asaas.com/i/pay_1' });
    const create = calls.find((c) => c.method === 'POST')!;
    expect(create.body).toMatchObject({
      customer: 'cus_123',
      billingType: 'UNDEFINED',
      value: 149,
      cycle: 'MONTHLY',
      externalReference: MARKER,
    });
  });

  it('createCheckout with trial pushes the first due date 14 days out and stamps the marker', async () => {
    const { fetch, calls } = mockFetch([
      { method: 'GET', match: '/subscriptions?customer=cus_123', body: { data: [], hasMore: false } },
      { method: 'POST', match: '/subscriptions', body: SUBSCRIPTION },
      {
        method: 'GET',
        match: '/subscriptions/sub_123/payments',
        body: { data: [{ id: 'pay_1', invoiceUrl: 'https://sandbox.asaas.com/i/pay_1' }], hasMore: false },
      },
    ]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    const before = Date.now();
    await adapter.createCheckout({
      customerRef: 'cus_123',
      orgId: 'org-1',
      userId: 'user-1',
      email: 'a@b.c',
      plan: { tier: 'STARTER', monthlyCents: 4900, yearlyCents: 49000, currency: 'brl' },
      period: 'MONTHLY',
      allowTrial: true,
      identifier: 'purchase-1',
      metadata: {},
      returnUrls: { success: 'https://app/success', cancel: 'https://app/cancel' },
      mode: 'hosted',
    });
    const create = calls.find((c) => c.method === 'POST')!.body as { nextDueDate: string; externalReference: string };
    const due = new Date(`${create.nextDueDate}T12:00:00Z`).getTime();
    expect(due - before).toBeGreaterThan(13 * 24 * 60 * 60 * 1000);
    expect(due - before).toBeLessThan(15 * 24 * 60 * 60 * 1000);
    expect(create.externalReference).toContain('|trial:');
  });

  it('webhook rejects a wrong token before parsing', async () => {
    const { fetch } = mockFetch([]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    await expect(
      webhook(adapter, { id: 'evt_1', event: 'PAYMENT_RECEIVED', payment: { id: 'pay_1' } }, 'wrong'),
    ).rejects.toBeInstanceOf(PaymentsWebhookVerificationError);
  });

  it('PAYMENT_RECEIVED emits subscription.updated + payment.succeeded in BRL cents', async () => {
    const { fetch } = mockFetch([{ method: 'GET', match: '/subscriptions/sub_123', body: SUBSCRIPTION }]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    const receipt = await webhook(adapter, {
      id: 'evt_123',
      event: 'PAYMENT_RECEIVED',
      payment: { id: 'pay_1', customer: 'cus_123', subscription: 'sub_123', value: 149, status: 'RECEIVED' },
    });
    expect(receipt.eventId).toBe('asaas:payment-paid:pay_1'); // audit M1 canonical paid-fact id
    expect(receipt.events).toHaveLength(2);
    expect(receipt.events[0]).toMatchObject({
      type: 'subscription.updated',
      customerRef: 'cus_123',
      orgIdHint: 'org-1',
      state: { tier: 'PRO', period: 'MONTHLY', status: 'active', identifier: 'purchase-1', providerSubscriptionRef: 'sub_123' },
    });
    expect(receipt.events[1]).toMatchObject({
      type: 'payment.succeeded',
      customerRef: 'cus_123',
      amountCents: 14900,
      currency: 'brl',
      isAddon: false,
      providerSubscriptionRef: 'sub_123',
      subscriptionStatus: 'active',
    });
  });

  it('PAYMENT_OVERDUE enters dunning via subscription.past_due', async () => {
    const { fetch } = mockFetch([]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    const receipt = await webhook(adapter, {
      id: 'evt_124',
      event: 'PAYMENT_OVERDUE',
      payment: { id: 'pay_1', customer: 'cus_123', subscription: 'sub_123', value: 149, status: 'OVERDUE', externalReference: MARKER },
    });
    expect(receipt.events).toEqual([
      { type: 'subscription.past_due', customerRef: 'cus_123', providerSubscriptionRef: 'sub_123' },
    ]);
  });

  it('PAYMENT_REFUNDED maps to a full refund scoped to the subscription', async () => {
    const { fetch } = mockFetch([]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    const receipt = await webhook(adapter, {
      id: 'evt_125',
      event: 'PAYMENT_REFUNDED',
      payment: { id: 'pay_1', customer: 'cus_123', subscription: 'sub_123', value: 149, status: 'REFUNDED', externalReference: MARKER },
    });
    expect(receipt.events[0]).toMatchObject({
      type: 'payment.refunded',
      providerChargeRef: 'pay_1',
      providerSubscriptionRef: 'sub_123',
      amountCents: 14900,
      fullRefund: true,
    });
  });

  it('foreign traffic without the Organicat marker is skipRecord', async () => {
    const { fetch } = mockFetch([
      { method: 'GET', match: '/subscriptions/sub_other', body: { id: 'sub_other', customer: 'cus_x', status: 'ACTIVE' } },
    ]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    const receipt = await webhook(adapter, {
      id: 'evt_126',
      event: 'PAYMENT_RECEIVED',
      payment: { id: 'pay_x', customer: 'cus_x', subscription: 'sub_other', value: 10, status: 'RECEIVED' },
    });
    expect(receipt.skipRecord).toBe(true);
    expect(receipt.events).toEqual([]);
  });

  it('trial PAYMENT_CREATED activates a trialing state', async () => {
    const trialEnds = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
    const trialMarker = `${MARKER}|trial:${trialEnds.toISOString()}`;
    const { fetch } = mockFetch([
      { method: 'GET', match: '/subscriptions/sub_123', body: { ...SUBSCRIPTION, externalReference: trialMarker } },
    ]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    const receipt = await webhook(adapter, {
      id: 'evt_127',
      event: 'PAYMENT_CREATED',
      payment: { id: 'pay_1', customer: 'cus_123', subscription: 'sub_123', value: 149, status: 'PENDING' },
    });
    expect(receipt.events).toHaveLength(1);
    expect(receipt.events[0]).toMatchObject({
      type: 'subscription.activated',
      state: { status: 'trialing', isTrialing: true },
    });
  });

  it('setCancelAtPeriodEnd deletes at the vendor and returns the period end as cancelAt', async () => {
    const { fetch, calls } = mockFetch([
      { method: 'GET', match: '/subscriptions?customer=cus_123', body: { data: [SUBSCRIPTION], hasMore: false } },
      { method: 'DELETE', match: '/subscriptions/sub_123', body: { deleted: true } },
    ]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    const result = await adapter.setCancelAtPeriodEnd('cus_123', true);
    expect(result.canceledNow).toBe(false);
    expect(result.cancelAtPeriodEnd).toBe(true);
    expect(result.cancelAt?.toISOString().slice(0, 10)).toBe('2027-01-26');
    expect(calls.some((c) => c.method === 'DELETE')).toBe(true);
    // Undo while the vendor subscription is still live is idempotent.
    await expect(adapter.setCancelAtPeriodEnd('cus_123', false)).resolves.toMatchObject({
      cancelAt: null,
      providerSubscriptionRef: 'sub_123',
    });
  });

  it('fetchSubscriptionState returns null for a missing subscription', async () => {
    const { fetch } = mockFetch([]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    await expect(
      adapter.fetchSubscriptionState({ customerRef: 'cus_123', providerSubscriptionRef: 'sub_missing' }),
    ).resolves.toBeNull();
  });

  it('fetchSubscriptionState: an old OVERDUE behind a newer PENDING is past_due, not active (M5/H8)', async () => {
    const { fetch } = mockFetch([
      {
        method: 'GET',
        match: '/subscriptions/sub_123/payments',
        body: {
          data: [
            { id: 'pay_old', status: 'OVERDUE', dueDate: '2026-12-01', value: 149 },
            { id: 'pay_next', status: 'PENDING', dueDate: '2027-01-26', value: 149 },
          ],
          hasMore: false,
        },
      },
      { method: 'GET', match: '/subscriptions/sub_123', body: SUBSCRIPTION },
    ]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    const state = await adapter.fetchSubscriptionState({
      customerRef: 'cus_123',
      providerSubscriptionRef: 'sub_123',
    });
    expect(state?.status).toBe('past_due');
  });

  it('fetchSubscriptionState: a PENDING charge past its due date is past_due (trial unpaid, OVERDUE webhook lost)', async () => {
    const { fetch } = mockFetch([
      {
        method: 'GET',
        match: '/subscriptions/sub_123/payments',
        body: {
          data: [{ id: 'pay_1', status: 'PENDING', dueDate: '2020-01-01', value: 149 }],
          hasMore: false,
        },
      },
      { method: 'GET', match: '/subscriptions/sub_123', body: SUBSCRIPTION },
    ]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    const state = await adapter.fetchSubscriptionState({
      customerRef: 'cus_123',
      providerSubscriptionRef: 'sub_123',
    });
    expect(state?.status).toBe('past_due');
  });

  it('fetchSubscriptionState rejects when the payments list fails instead of reading as active', async () => {
    const { fetch } = mockFetch([
      {
        method: 'GET',
        match: '/subscriptions/sub_123/payments',
        status: 500,
        body: { errors: [{ description: 'boom' }] },
      },
      { method: 'GET', match: '/subscriptions/sub_123', body: SUBSCRIPTION },
    ]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    await expect(
      adapter.fetchSubscriptionState({
        customerRef: 'cus_123',
        providerSubscriptionRef: 'sub_123',
      }),
    ).rejects.toThrow();
  });

  it('listCharges only returns Organicat charges', async () => {
    const { fetch } = mockFetch([
      { method: 'GET', match: '/subscriptions?customer=cus_123', body: { data: [SUBSCRIPTION], hasMore: false } },
      {
        method: 'GET',
        match: '/payments?customer=cus_123',
        body: {
          data: [
            { id: 'pay_1', customer: 'cus_123', subscription: 'sub_123', value: 149, status: 'RECEIVED', dateCreated: '2026-12-26', invoiceUrl: 'https://i/1' },
            { id: 'pay_2', customer: 'cus_123', subscription: 'sub_other', value: 10, status: 'RECEIVED', dateCreated: '2026-12-20' },
          ],
          hasMore: false,
        },
      },
      { method: 'GET', match: '/subscriptions/sub_123', body: SUBSCRIPTION },
    ]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    const charges = await adapter.listCharges('cus_123');
    expect(charges).toHaveLength(1);
    expect(charges[0]).toMatchObject({ id: 'pay_1', amountCents: 14900, currency: 'brl', refunded: false });
  });

  // ---- F1-08 plan change / proration ----
  const day = (offset: number) =>
    new Date(Date.now() + offset * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const liveSub = (over: Record<string, unknown> = {}) => ({
    ...SUBSCRIPTION,
    value: 49,
    nextDueDate: day(15),
    externalReference: 'organicat|org:org-1|id:purchase-1|tier:STARTER|period:MONTHLY',
    ...over,
  });
  const settled = {
    id: 'pay_old', customer: 'cus_123', subscription: 'sub_123', value: 49,
    status: 'RECEIVED', dueDate: day(-15),
  };
  const planReq = (over: Record<string, unknown> = {}) => ({
    customerRef: 'cus_123',
    currentTier: 'STARTER' as const,
    plan: { tier: 'PRO' as const, monthlyCents: 14900, yearlyCents: 149000, currency: 'brl' },
    period: 'MONTHLY' as const,
    direction: 'upgrade' as const,
    identifier: 'change-1',
    userId: 'user-1',
    metadata: {},
    ...over,
  });

  it('previewProration quotes half the difference mid-cycle', async () => {
    const { fetch } = mockFetch([
      { method: 'GET', match: '/subscriptions?customer=cus_123', body: { data: [liveSub()], hasMore: false } },
      { method: 'GET', match: '/subscriptions/sub_123/payments', body: { data: [settled], hasMore: false } },
      { method: 'GET', match: '/subscriptions/sub_123', body: SUBSCRIPTION },
    ]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    const quote = await adapter.previewProration({
      customerRef: 'cus_123',
      plan: planReq().plan,
      period: 'MONTHLY',
    });
    // ~15 of 30 days left: (14900-4900)/2 = 5000. The fixture dates are
    // date-only (UTC), so the time of day shifts the quote by up to ~1 day.
    expect(quote.amountCents).toBeGreaterThan(4700);
    expect(quote.amountCents).toBeLessThan(5300);
  });

  it('upgrade creates a standalone prorated charge and leaves the subscription untouched', async () => {
    const { fetch, calls } = mockFetch([
      { method: 'GET', match: '/subscriptions?customer=cus_123', body: { data: [liveSub()], hasMore: false } },
      { method: 'GET', match: '/subscriptions/sub_123/payments', body: { data: [settled], hasMore: false } },
      { method: 'POST', match: '/payments', body: { id: 'pay_pro', invoiceUrl: 'https://sandbox.asaas.com/i/pay_pro' } },
      { method: 'GET', match: '/subscriptions/sub_123', body: SUBSCRIPTION },
    ]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    const result = await adapter.changePlan(planReq());
    expect(result).toEqual({ kind: 'redirect', url: 'https://sandbox.asaas.com/i/pay_pro' });
    const charge = calls.find((c) => c.method === 'POST')!;
    expect(charge.body).toMatchObject({ customer: 'cus_123', billingType: 'UNDEFINED' });
    expect((charge.body as any).value).toBeGreaterThan(47);
    expect((charge.body as any).value).toBeLessThan(53);
    expect((charge.body as any).externalReference).toContain('prorate:sub_123');
    expect((charge.body as any).externalReference).toContain('tier:PRO');
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
  });

  it('confirmed prorated charge PUTs the new value/marker and emits the upgrade', async () => {
    const { fetch, calls } = mockFetch([
      { method: 'GET', match: '/subscriptions/sub_123', body: liveSub() },
      { method: 'PUT', match: '/subscriptions/sub_123', body: liveSub({ value: 149 }) },
      { method: 'GET', match: '/subscriptions/sub_123', body: SUBSCRIPTION },
    ]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    const receipt = await webhook(adapter, {
      id: 'evt_pro',
      event: 'PAYMENT_RECEIVED',
      payment: {
        id: 'pay_pro', customer: 'cus_123', value: 50, status: 'RECEIVED',
        externalReference:
          'organicat|org:org-1|id:change-1|tier:PRO|period:MONTHLY|prorate:sub_123|amount:14900',
      },
    });
    expect(receipt.events.map((e) => e.type)).toEqual(['subscription.updated', 'payment.succeeded']);
    // Audit M1: canonical paid-fact ledger id; no PUT during translation.
    expect(receipt.eventId).toBe('asaas:payment-paid:pay_pro');
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
    const updated = receipt.events[0] as any;
    expect(updated.state.tier).toBe('PRO');
    expect(updated.isProration).toBe(true);
    expect((receipt.events[1] as any).isProration).toBe(true);
    await updated.deferredVendorWrite();
    const put = calls.find((c) => c.method === 'PUT')!;
    expect(put.body).toMatchObject({ value: 149 });
    expect((put.body as any).externalReference).toContain('tier:PRO');
  });

  it('overdue prorated charge does not start grace on the base plan', async () => {
    const { fetch } = mockFetch([      { method: 'GET', match: '/subscriptions/sub_123', body: SUBSCRIPTION },
    ]);const adapter = new AsaasPaymentsAdapter(fetch);
    const receipt = await webhook(adapter, {
      id: 'evt_pro_overdue',
      event: 'PAYMENT_OVERDUE',
      payment: {
        id: 'pay_pro', customer: 'cus_123', value: 50, status: 'OVERDUE',
        externalReference:
          'organicat|org:org-1|id:change-1|tier:PRO|period:MONTHLY|prorate:sub_123|amount:14900',
      },
    });
    expect(receipt.events).toEqual([]);
    expect(receipt.skipRecord).toBeUndefined();
  });

  it('downgrade PUTs the lower value with a pending marker and defers', async () => {
    const sub = liveSub({
      value: 149,
      externalReference: 'organicat|org:org-1|id:purchase-1|tier:PRO|period:MONTHLY',
    });
    const { fetch, calls } = mockFetch([
      { method: 'GET', match: '/subscriptions?customer=cus_123', body: { data: [sub], hasMore: false } },
      { method: 'GET', match: '/subscriptions/sub_123/payments', body: { data: [{ ...settled, value: 149 }], hasMore: false } },
      { method: 'PUT', match: '/subscriptions/sub_123', body: sub },
      { method: 'GET', match: '/subscriptions/sub_123', body: SUBSCRIPTION },
    ]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    const result = await adapter.changePlan(
      planReq({
        currentTier: 'PRO',
        plan: { tier: 'STARTER', monthlyCents: 4900, yearlyCents: 49000, currency: 'brl' },
        direction: 'downgrade',
      }),
    );
    expect(result).toEqual({ kind: 'pending', tier: 'STARTER' });
    const put = calls.find((c) => c.method === 'PUT')!;
    expect(put.body).toMatchObject({ value: 49 });
    expect((put.body as any).externalReference).toContain('tier:PRO');
    expect((put.body as any).externalReference).toContain('pending:STARTER:MONTHLY');
  });

  it('trial upgrade defers to the first payment with no charge today', async () => {
    const trialEnd = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString();
    const sub = liveSub({
      nextDueDate: trialEnd.slice(0, 10),
      externalReference: `organicat|org:org-1|id:purchase-1|tier:STARTER|period:MONTHLY|trial:${trialEnd}`,
    });
    const { fetch, calls } = mockFetch([
      { method: 'GET', match: '/subscriptions?customer=cus_123', body: { data: [sub], hasMore: false } },
      {
        method: 'GET', match: '/subscriptions/sub_123/payments',
        body: { data: [{ id: 'pay_trial', status: 'PENDING', dueDate: trialEnd.slice(0, 10), value: 49 }], hasMore: false },
      },
      { method: 'PUT', match: '/subscriptions/sub_123', body: sub },
      { method: 'PUT', match: '/payments/pay_trial', body: { id: 'pay_trial' } },
      { method: 'GET', match: '/subscriptions/sub_123', body: SUBSCRIPTION },
    ]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    const result = await adapter.changePlan(planReq());
    expect(result).toEqual({ kind: 'pending', tier: 'PRO' });
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
    const put = calls.find((c) => c.method === 'PUT' && c.url.includes('/subscriptions/'))!;
    expect(put.body).toMatchObject({ value: 149 });
    expect((put.body as any).externalReference).toContain('pending:PRO:MONTHLY');
  });

  it('plan change is refused while a charge is overdue (grace)', async () => {
    const { fetch } = mockFetch([
      { method: 'GET', match: '/subscriptions?customer=cus_123', body: { data: [liveSub()], hasMore: false } },
      {
        method: 'GET', match: '/subscriptions/sub_123/payments',
        body: { data: [{ ...settled, status: 'OVERDUE' }], hasMore: false },
      },
      { method: 'GET', match: '/subscriptions/sub_123', body: SUBSCRIPTION },
    ]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    await expect(adapter.changePlan(planReq())).rejects.toThrow(/vencida/);
  });

  it('plan change is refused when the subscription was cancelled (cancel-pending)', async () => {
    const { fetch } = mockFetch([
      {
        method: 'GET', match: '/subscriptions?customer=cus_123',
        body: { data: [liveSub({ deleted: true, status: 'INACTIVE' })], hasMore: false },
      },
      { method: 'GET', match: '/subscriptions/sub_123', body: SUBSCRIPTION },
    ]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    await expect(adapter.changePlan(planReq())).rejects.toThrow(/Não há assinatura Asaas ativa/);
  });

  // ---- F1-09/F1-10: cancel/resume + webhook states ----

  it('SUBSCRIPTION_DELETED preserves paid time (own period-end cancel must not tear down early)', async () => {
    const { fetch } = mockFetch([      { method: 'GET', match: '/subscriptions/sub_123', body: SUBSCRIPTION },
    ]);const adapter = new AsaasPaymentsAdapter(fetch);
    const receipt = await webhook(adapter, {
      id: 'evt_del_1',
      event: 'SUBSCRIPTION_DELETED',
      subscription: { ...SUBSCRIPTION, deleted: true, status: 'INACTIVE' },
    });
    expect(receipt.eventId).toBe('evt_del_1');
    expect(receipt.events).toEqual([
      {
        type: 'subscription.canceled',
        customerRef: 'cus_123',
        providerSubscriptionRef: 'sub_123',
        identifier: 'purchase-1',
        preservePaidTime: true,
      },
    ]);
  });

  it('cancel with the period already over (overdue/grace) ends now, no paid time to preserve', async () => {
    const overdue = { ...SUBSCRIPTION, nextDueDate: '2020-01-01' };
    const { fetch } = mockFetch([
      { method: 'GET', match: '/subscriptions?customer=cus_123', body: { data: [overdue], hasMore: false } },
      { method: 'DELETE', match: '/subscriptions/sub_123', body: { deleted: true } },
      { method: 'GET', match: '/subscriptions/sub_123', body: SUBSCRIPTION },
    ]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    const result = await adapter.setCancelAtPeriodEnd('cus_123', true);
    expect(result.canceledNow).toBe(true);
  });

  it('undo recreates the vendor subscription charging at the scheduled end, same identifier', async () => {
    const nextDueDate = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
    const { fetch, calls } = mockFetch([
      { method: 'GET', match: '/subscriptions?customer=cus_123', body: { data: [{ ...SUBSCRIPTION, deleted: true, status: 'INACTIVE' }], hasMore: false } },
      { method: 'POST', match: '/subscriptions', body: { ...SUBSCRIPTION, id: 'sub_new' } },
      { method: 'GET', match: '/subscriptions/sub_123', body: SUBSCRIPTION },
    ]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    const result = await adapter.setCancelAtPeriodEnd('cus_123', false, {
      orgId: 'org-1',
      tier: 'PRO',
      period: 'MONTHLY',
      amountCents: 14900,
      nextDueDate,
      identifier: 'purchase-1',
    });
    expect(result).toMatchObject({ cancelAt: null, canceledNow: false, providerSubscriptionRef: 'sub_new' });
    const create = calls.find((c) => c.method === 'POST')!;
    expect(create.body).toMatchObject({
      customer: 'cus_123',
      billingType: 'UNDEFINED',
      value: 149,
      cycle: 'MONTHLY',
      nextDueDate: nextDueDate.toISOString().slice(0, 10),
      externalReference: MARKER,
    });
  });

  it('undo is idempotent when a live vendor subscription already exists', async () => {
    const { fetch, calls } = mockFetch([
      { method: 'GET', match: '/subscriptions?customer=cus_123', body: { data: [SUBSCRIPTION], hasMore: false } },
      { method: 'GET', match: '/subscriptions/sub_123', body: SUBSCRIPTION },
    ]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    const result = await adapter.setCancelAtPeriodEnd('cus_123', false, {
      orgId: 'org-1', tier: 'PRO', period: 'MONTHLY', amountCents: 14900,
      nextDueDate: new Date(Date.now() + 86400000), identifier: 'purchase-1',
    });
    expect(result.providerSubscriptionRef).toBe('sub_123');
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('chargeback maps to payment.disputed scoped to the subscription', async () => {
    const { fetch } = mockFetch([      { method: 'GET', match: '/subscriptions/sub_123', body: SUBSCRIPTION },
    ]);const adapter = new AsaasPaymentsAdapter(fetch);
    for (const event of ['PAYMENT_CHARGEBACK_REQUESTED', 'PAYMENT_CHARGEBACK_DISPUTE']) {
      const receipt = await webhook(adapter, {
        id: `evt_cb_${event}`,
        event,
        payment: { id: 'pay_1', customer: 'cus_123', subscription: 'sub_123', value: 149, status: 'CHARGEBACK_REQUESTED', externalReference: MARKER },
      });
      expect(receipt.events[0]).toMatchObject({
        type: 'payment.disputed',
        providerChargeRef: 'pay_1',
        providerSubscriptionRef: 'sub_123',
        amountCents: 14900,
      });
    }
  });

  it('partial refund is not a full refund; PAYMENT_DELETED needs no state change', async () => {
    const { fetch } = mockFetch([      { method: 'GET', match: '/subscriptions/sub_123', body: SUBSCRIPTION },
    ]);const adapter = new AsaasPaymentsAdapter(fetch);
    const partial = await webhook(adapter, {
      id: 'evt_pr_1',
      event: 'PAYMENT_PARTIALLY_REFUNDED',
      payment: { id: 'pay_1', customer: 'cus_123', subscription: 'sub_123', value: 50, status: 'REFUNDED', externalReference: MARKER },
    });
    expect(partial.events[0]).toMatchObject({ type: 'payment.refunded', fullRefund: false });
    const deleted = await webhook(adapter, {
      id: 'evt_pd_1',
      event: 'PAYMENT_DELETED',
      payment: { id: 'pay_2', customer: 'cus_123', subscription: 'sub_123', value: 149, status: 'DELETED', externalReference: MARKER },
    });
    expect(deleted.events).toEqual([]);
    expect(deleted.skipRecord).toBeUndefined();
  });

  it('confirmed-after-grace reports an active subscription (grace clears in the orchestrator)', async () => {
    const { fetch } = mockFetch([
      { method: 'GET', match: '/subscriptions/sub_123', body: SUBSCRIPTION },
      { method: 'GET', match: '/subscriptions/sub_123', body: SUBSCRIPTION },
    ]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    const receipt = await webhook(adapter, {
      id: 'evt_conf_1',
      event: 'PAYMENT_CONFIRMED',
      payment: { id: 'pay_1', customer: 'cus_123', subscription: 'sub_123', value: 149, status: 'CONFIRMED', externalReference: MARKER },
    });
    expect(receipt.events).toContainEqual(
      expect.objectContaining({ type: 'subscription.updated', state: expect.objectContaining({ status: 'active' }) }),
    );
    expect(receipt.events).toContainEqual(
      expect.objectContaining({ type: 'payment.succeeded', subscriptionStatus: 'active' }),
    );
  });

  // ---- audit 2026-12-28 items 1/3/5 (H1/H4/H6) ----

  const checkoutReq = (over: Record<string, unknown> = {}) => ({
    customerRef: 'cus_123',
    orgId: 'org-1',
    userId: 'user-1',
    email: 'a@b.c',
    plan: { tier: 'PRO' as const, monthlyCents: 14900, yearlyCents: 149000, currency: 'brl' },
    period: 'MONTHLY' as const,
    allowTrial: false,
    identifier: 'purchase-2',
    metadata: {},
    returnUrls: { success: 'https://app/success', cancel: 'https://app/cancel' },
    mode: 'hosted' as const,
    ...over,
  });

  it('H1: repeated checkout reuses the pending invoice instead of creating a second subscription', async () => {
    const { fetch, calls } = mockFetch([
      { method: 'GET', match: '/subscriptions?customer=cus_123', body: { data: [SUBSCRIPTION], hasMore: false } },
      {
        method: 'GET', match: '/subscriptions/sub_123/payments',
        body: { data: [{ id: 'pay_1', status: 'PENDING', dueDate: '2027-01-26', invoiceUrl: 'https://sandbox.asaas.com/i/pay_1' }], hasMore: false },
      },
      { method: 'GET', match: '/subscriptions/sub_123', body: SUBSCRIPTION },
    ]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    await expect(adapter.createCheckout(checkoutReq())).resolves.toEqual({
      kind: 'redirect',
      url: 'https://sandbox.asaas.com/i/pay_1',
    });
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('H1: checkout for an already-paid same plan sells nothing again', async () => {
    const { fetch, calls } = mockFetch([
      { method: 'GET', match: '/subscriptions?customer=cus_123', body: { data: [SUBSCRIPTION], hasMore: false } },
      {
        method: 'GET', match: '/subscriptions/sub_123/payments',
        body: { data: [{ id: 'pay_1', status: 'RECEIVED', dueDate: '2026-12-26', invoiceUrl: 'https://i/1' }], hasMore: false },
      },
      { method: 'GET', match: '/subscriptions/sub_123', body: SUBSCRIPTION },
    ]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    await expect(adapter.createCheckout(checkoutReq())).resolves.toEqual({ kind: 'applied' });
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('H1: unpaid leftover of a different plan is cancelled before creating the new checkout', async () => {
    const other = {
      ...SUBSCRIPTION, id: 'sub_old', value: 49,
      externalReference: 'organicat|org:org-1|id:purchase-0|tier:STARTER|period:MONTHLY',
    };
    const { fetch, calls } = mockFetch([
      { method: 'GET', match: '/subscriptions?customer=cus_123', body: { data: [other], hasMore: false } },
      {
        method: 'GET', match: '/subscriptions/sub_old/payments',
        body: { data: [{ id: 'pay_old', status: 'PENDING', dueDate: '2027-01-26', invoiceUrl: 'https://i/old' }], hasMore: false },
      },
      { method: 'DELETE', match: '/subscriptions/sub_old', body: { deleted: true } },
      { method: 'POST', match: '/subscriptions', body: SUBSCRIPTION },
      {
        method: 'GET', match: '/subscriptions/sub_123/payments',
        body: { data: [{ id: 'pay_1', status: 'PENDING', invoiceUrl: 'https://i/new' }], hasMore: false },
      },
      { method: 'GET', match: '/subscriptions/sub_123', body: SUBSCRIPTION },
    ]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    await expect(adapter.createCheckout(checkoutReq())).resolves.toEqual({
      kind: 'redirect', url: 'https://i/new',
    });
    expect(calls.some((c) => c.method === 'DELETE' && c.url.includes('sub_old'))).toBe(true);
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1);
  });

  it('H1: checkout against a paid different plan is refused, never a second subscription', async () => {
    const other = {
      ...SUBSCRIPTION, id: 'sub_old', value: 49,
      externalReference: 'organicat|org:org-1|id:purchase-0|tier:STARTER|period:MONTHLY',
    };
    const { fetch, calls } = mockFetch([
      { method: 'GET', match: '/subscriptions?customer=cus_123', body: { data: [other], hasMore: false } },
      {
        method: 'GET', match: '/subscriptions/sub_old/payments',
        body: { data: [{ id: 'pay_old', status: 'RECEIVED', dueDate: '2026-12-26' }], hasMore: false },
      },
      { method: 'GET', match: '/subscriptions/sub_123', body: SUBSCRIPTION },
    ]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    await expect(adapter.createCheckout(checkoutReq())).rejects.toThrow(/já existe uma assinatura/i);
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('H4: cancelling an already-deleted subscription with paid time left preserves the period end', async () => {
    const deleted = { ...SUBSCRIPTION, deleted: true, status: 'INACTIVE' };
    const { fetch, calls } = mockFetch([
      { method: 'GET', match: '/subscriptions?customer=cus_123', body: { data: [deleted], hasMore: false } },
      { method: 'GET', match: '/subscriptions/sub_123', body: SUBSCRIPTION },
    ]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    const result = await adapter.setCancelAtPeriodEnd('cus_123', true);
    expect(result.canceledNow).toBe(false);
    expect(result.cancelAtPeriodEnd).toBe(true);
    expect(result.cancelAt?.toISOString().slice(0, 10)).toBe('2027-01-26');
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
  });

  it('H6: isConfigured requires API key + webhook token + a valid ASAAS_ENV', () => {
    const { fetch } = mockFetch([      { method: 'GET', match: '/subscriptions/sub_123', body: SUBSCRIPTION },
    ]);const adapter = new AsaasPaymentsAdapter(fetch);
    expect(adapter.isConfigured()).toBe(true);
    delete process.env.ASAAS_WEBHOOK_TOKEN;
    expect(adapter.isConfigured()).toBe(false);
    process.env.ASAAS_WEBHOOK_TOKEN = 'webhook-secret';
    process.env.ASAAS_ENV = 'sandbx';
    expect(adapter.isConfigured()).toBe(false);
    process.env.ASAAS_ENV = 'production';
    expect(adapter.isConfigured()).toBe(true);
    delete process.env.ASAAS_API_KEY;
    expect(adapter.isConfigured()).toBe(false);
  });

  it('H6: an invalid ASAAS_ENV fails closed instead of hitting the production API', async () => {
    process.env.ASAAS_ENV = 'sandbx';
    const { fetch, calls } = mockFetch([      { method: 'GET', match: '/subscriptions/sub_123', body: SUBSCRIPTION },
    ]);const adapter = new AsaasPaymentsAdapter(fetch);
    await expect(adapter.createCheckout(checkoutReq())).rejects.toThrow(/ASAAS_ENV inválido/);
    expect(calls).toHaveLength(0);
  });
});
