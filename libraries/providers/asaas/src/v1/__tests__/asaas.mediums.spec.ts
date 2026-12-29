import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AsaasPaymentsAdapter } from '../payments.adapter';

/**
 * Audit 2026-12-28 billing mediums (front A): M1 deferred proration write
 * + canonical paid-fact id, M3 period-switch guards, M4 resume marker,
 * M5 expired-trial past_due, M8 ensureCustomer validation, M13 charges/
 * refund, M14 pt-BR errors without vendor body echo.
 */

type Route = { method: string; match: string; status?: number; body: unknown };

function mockFetch(routes: Route[]) {
  const calls: Array<{ url: string; method: string; body?: any }> = [];
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method || 'GET';
    calls.push({
      url: String(url),
      method,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    const route = routes.find(
      (r) => r.method === method && String(url).includes(r.match)
    );
    if (!route) {
      return new Response(
        JSON.stringify({ errors: [{ description: 'not mocked cpfCnpj 52998224725' }] }),
        { status: 404 }
      );
    }
    return new Response(JSON.stringify(route.body), {
      status: route.status || 200,
    });
  });
  return { fetch: fetch as never, calls };
}

const plan = (tier: string, monthly: number) => ({
  tier,
  monthlyCents: monthly,
  yearlyCents: monthly * 10,
  currency: 'brl',
});

function webhook(adapter: AsaasPaymentsAdapter, payload: unknown) {
  return adapter.receiveWebhook({
    rawBody: Buffer.from(JSON.stringify(payload)),
    headers: { 'asaas-access-token': 'webhook-secret' },
    query: {},
  });
}

describe('Asaas mediums (audit 2026-12-28 front A)', () => {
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

  it('M1: CONFIRMED and RECEIVED of one charge share the ledger id', async () => {
    const sub = {
      id: 'sub_1', customer: 'cus_1', status: 'ACTIVE', value: 149,
      nextDueDate: '2027-01-26',
      externalReference: 'organicat|org:org-1|id:p1|tier:PRO|period:MONTHLY',
    };
    const { fetch } = mockFetch([
      { method: 'GET', match: '/subscriptions/sub_1', body: sub },
    ]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    const payment = {
      id: 'pay_1', customer: 'cus_1', subscription: 'sub_1', value: 149,
      status: 'CONFIRMED',
    };
    const a = await webhook(adapter, { id: 'evt_a', event: 'PAYMENT_CONFIRMED', payment });
    const b = await webhook(adapter, {
      id: 'evt_b', event: 'PAYMENT_RECEIVED',
      payment: { ...payment, status: 'RECEIVED' },
    });
    expect(a.eventId).toBe('asaas:payment-paid:pay_1');
    expect(b.eventId).toBe(a.eventId);
  });

  it('M1: prorate marker without amount never PUTs value 0', async () => {
    const { fetch, calls } = mockFetch([]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    const receipt = await webhook(adapter, {
      id: 'evt_x',
      event: 'PAYMENT_RECEIVED',
      payment: {
        id: 'pay_x', customer: 'cus_1', value: 50, status: 'RECEIVED',
        externalReference:
          'organicat|org:org-1|id:c1|tier:TEAM|period:MONTHLY|prorate:sub_1',
      },
    });
    expect(receipt.events).toEqual([]);
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
  });

  it('M2: prorated upgrade preserves a scheduled downgrade in the marker', async () => {
    const base = {
      id: 'sub_1', customer: 'cus_1', status: 'ACTIVE', value: 49,
      nextDueDate: '2027-01-26',
      externalReference:
        'organicat|org:org-1|id:p1|tier:PRO|period:MONTHLY|pending:STARTER:MONTHLY',
    };
    const { fetch, calls } = mockFetch([
      { method: 'GET', match: '/subscriptions/sub_1', body: base },
      { method: 'PUT', match: '/subscriptions/sub_1', body: base },
    ]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    const receipt = await webhook(adapter, {
      id: 'evt_p',
      event: 'PAYMENT_RECEIVED',
      payment: {
        id: 'pay_p', customer: 'cus_1', value: 100, status: 'RECEIVED',
        externalReference:
          'organicat|org:org-1|id:c1|tier:TEAM|period:MONTHLY|prorate:sub_1|amount:39900',
      },
    });
    const updated = receipt.events[0] as any;
    expect(updated.state.pendingTier).toBe('STARTER');
    await updated.deferredVendorWrite();
    const put = calls.find((c) => c.method === 'PUT')!;
    expect(put.body.externalReference).toContain('pending:STARTER:MONTHLY');
    expect(put.body.value).toBe(399);
  });

  it('M3: downgrade with period switch is refused in pt-BR, no PUT', async () => {
    const sub = {
      id: 'sub_1', customer: 'cus_1', status: 'ACTIVE', value: 149,
      nextDueDate: '2027-01-26',
      externalReference: 'organicat|org:org-1|id:p1|tier:PRO|period:MONTHLY',
    };
    const { fetch, calls } = mockFetch([
      { method: 'GET', match: '/subscriptions?customer=cus_1', body: { data: [sub], hasMore: false } },
      { method: 'GET', match: '/subscriptions/sub_1/payments', body: { data: [], hasMore: false } },
    ]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    await expect(
      adapter.changePlan({
        customerRef: 'cus_1', currentTier: 'PRO', plan: plan('STARTER', 4900) as never,
        period: 'YEARLY', direction: 'downgrade', identifier: 'c1', userId: 'u1', metadata: {},
      })
    ).rejects.toThrow(/período de cobrança atual/);
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
  });

  it('M4: resume recreates with pending downgrade + trial in the marker', async () => {
    const deleted = {
      id: 'sub_old', customer: 'cus_1', status: 'INACTIVE', deleted: true,
      value: 149, nextDueDate: '2027-02-01',
      externalReference: 'organicat|org:org-1|id:p1|tier:PRO|period:MONTHLY',
    };
    const { fetch, calls } = mockFetch([
      { method: 'GET', match: '/subscriptions?customer=cus_1', body: { data: [deleted], hasMore: false } },
      { method: 'POST', match: '/subscriptions', body: { id: 'sub_new' } },
    ]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    const trialEndsAt = new Date(Date.now() + 5 * 86400000);
    const result = await adapter.setCancelAtPeriodEnd('cus_1', false, {
      orgId: 'org-1', tier: 'PRO', period: 'MONTHLY', amountCents: 4900,
      nextDueDate: trialEndsAt, identifier: 'p1',
      pendingTier: 'STARTER', pendingPeriod: 'MONTHLY', trialEndsAt,
    });
    expect(result.providerSubscriptionRef).toBe('sub_new');
    const post = calls.find((c) => c.method === 'POST')!;
    expect(post.body.value).toBe(49);
    expect(post.body.externalReference).toContain('pending:STARTER:MONTHLY');
    expect(post.body.externalReference).toContain('trial:');
  });

  it('M5: expired trial with only a future PENDING charge is past_due', async () => {
    const trialEnd = new Date(Date.now() - 86400000).toISOString();
    const sub = {
      id: 'sub_1', customer: 'cus_1', status: 'ACTIVE', value: 149,
      nextDueDate: '2027-03-01',
      externalReference: `organicat|org:org-1|id:p1|tier:PRO|period:MONTHLY|trial:${trialEnd}`,
    };
    const { fetch } = mockFetch([
      { method: 'GET', match: '/subscriptions/sub_1/payments', body: { data: [{ id: 'pay_1', status: 'PENDING', dueDate: '2027-03-01', value: 149 }], hasMore: false } },
      { method: 'GET', match: '/subscriptions/sub_1', body: sub },
    ]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    const state = await adapter.fetchSubscriptionState({
      customerRef: 'cus_1', providerSubscriptionRef: 'sub_1',
    });
    expect(state?.status).toBe('past_due');
  });

  it('M8: deleted stored customer falls through to recreate', async () => {
    const { fetch, calls } = mockFetch([
      { method: 'GET', match: '/customers/cus_dead', body: { id: 'cus_dead', deleted: true } },
      { method: 'GET', match: '/customers?externalReference=org-1', body: { data: [], hasMore: false } },
      { method: 'POST', match: '/customers', body: { id: 'cus_new' } },
    ]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    await expect(
      adapter.ensureCustomer({
        orgId: 'org-1', orgName: 'Org', email: 'o@x.y', existingRef: 'cus_dead',
        payerName: 'Owner', taxId: '52998224725',
      })
    ).resolves.toBe('cus_new');
    expect(calls.some((c) => c.method === 'POST')).toBe(true);
  });

  it('M13: listCharges reports real status and partial refund amount', async () => {
    const sub = {
      id: 'sub_1', customer: 'cus_1', status: 'ACTIVE',
      externalReference: 'organicat|org:org-1|id:p1|tier:PRO|period:MONTHLY',
    };
    const { fetch } = mockFetch([
      { method: 'GET', match: '/subscriptions?customer=cus_1', body: { data: [sub], hasMore: false } },
      {
        method: 'GET', match: '/payments?customer=cus_1',
        body: {
          data: [
            { id: 'pay_1', subscription: 'sub_1', value: 149, status: 'PARTIALLY_REFUNDED', refundedValue: 50, dueDate: '2026-12-01' },
            { id: 'pay_2', subscription: 'sub_1', value: 149, status: 'PENDING', dueDate: '2027-01-01' },
            { id: 'pay_3', subscription: 'sub_1', value: 149, status: 'OVERDUE', dueDate: '2026-11-01' },
          ],
          hasMore: false,
        },
      },
    ]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    const charges = await adapter.listCharges('cus_1');
    const byId = Object.fromEntries(charges.map((c) => [c.id, c]));
    expect(byId.pay_1.status).toBe('partially_refunded');
    expect(byId.pay_1.amountRefundedCents).toBe(5000);
    expect(byId.pay_2.status).toBe('pending');
    expect(byId.pay_3.status).toBe('failed');
  });

  it('M13: refund refuses a non-settled charge', async () => {
    const { fetch, calls } = mockFetch([
      { method: 'GET', match: '/payments/pay_1', body: { id: 'pay_1', customer: 'cus_1', status: 'PENDING', value: 149 } },
    ]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    const result = await adapter.refund('cus_1', ['pay_1']);
    expect(result).toEqual({ refunded: [], failed: ['pay_1'] });
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('M14: vendor error body (with PII) is never echoed', async () => {
    const { fetch } = mockFetch([]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    await expect(
      adapter.ensureCustomer({
        orgId: 'org-1', orgName: 'Org', email: 'o@x.y', existingRef: 'cus_dead',
        taxId: '52998224725',
      })
    ).rejects.toThrow(/Falha na comunicação com o Asaas/);
    // The 404 on the stored customer falls through; force a hard error:
    const failing = new AsaasPaymentsAdapter(
      (async () =>
        new Response(JSON.stringify({ errors: [{ description: 'cpfCnpj 52998224725 inválido' }] }), {
          status: 400,
        })) as never
    );
    const err = await failing
      .ensureCustomer({ orgId: 'org-1', orgName: 'Org', email: 'o@x.y', existingRef: 'cus_1' })
      .catch((e) => e);
    expect(err.message).not.toContain('52998224725');
    expect(err.message).toContain('HTTP 400');
  });
});
