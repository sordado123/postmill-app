import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AsaasPaymentsAdapter } from '../payments.adapter';

/** Audit 2026-12-28 billing L1–L4 + L6 description regression tests. */
type Route = { method: string; match: string; body: unknown };
function mockFetch(routes: Route[]) {
  const calls: Array<{ url: string; method: string; body?: any }> = [];
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method || 'GET';
    calls.push({ url: String(url), method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const route = routes.find((r) => r.method === method && String(url).includes(r.match));
    if (!route) return new Response(JSON.stringify({ errors: [{ description: 'not mocked' }] }), { status: 404 });
    return new Response(JSON.stringify(route.body), { status: 200 });
  });
  return { fetch: fetch as never, calls };
}
const marker = (id: string, extra = '') => `organicat|org:org-1|id:${id}|tier:PRO|period:MONTHLY${extra}`;
const sub = (id: string, idMarker: string, extra: Record<string, unknown> = {}) => ({
  id, customer: 'cus_1', status: 'ACTIVE', value: 149, nextDueDate: '2027-02-01',
  externalReference: marker(idMarker), ...extra,
});

describe('Asaas lows (audit 2026-12-28)', () => {
  beforeEach(() => {
    process.env.ASAAS_API_KEY = 'k';
    process.env.ASAAS_WEBHOOK_TOKEN = 'webhook-secret';
    process.env.ASAAS_ENV = 'sandbox';
  });
  afterEach(() => { vi.useRealTimers(); });

  it('L1: due date anchored in America/Sao_Paulo, not UTC; L6: pt-BR description', async () => {
    vi.useFakeTimers();
    // 2027-01-02 01:30 UTC = 2027-01-01 22:30 in São Paulo.
    vi.setSystemTime(new Date('2027-01-02T01:30:00Z'));
    const { fetch, calls } = mockFetch([
      { method: 'GET', match: '/subscriptions?customer=cus_1', body: { data: [], hasMore: false } },
      { method: 'POST', match: '/subscriptions', body: sub('sub_1', 'p1') },
      { method: 'GET', match: '/subscriptions/sub_1/payments', body: { data: [{ id: 'pay_1', invoiceUrl: 'https://x/i' }], hasMore: false } },
    ]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    await adapter.createCheckout({
      customerRef: 'cus_1', orgId: 'org-1', userId: 'u', email: 'a@b.c',
      plan: { tier: 'PRO', monthlyCents: 14900, yearlyCents: 149000, currency: 'brl' },
      period: 'MONTHLY', allowTrial: false, identifier: 'p1',
    } as never);
    const create = calls.find((c) => c.method === 'POST')!;
    expect(create.body.nextDueDate).toBe('2027-01-01');
    expect(create.body.description).toBe('Organicat Profissional (mensal)');
  });

  it('L2: finishTrial pulls earliest-due pending and clears trial marker', async () => {
    const trialEnd = new Date(Date.now() + 5 * 864e5).toISOString();
    const { fetch, calls } = mockFetch([
      { method: 'GET', match: '/subscriptions?customer=cus_1', body: { data: [sub('sub_1', 'p1', { externalReference: marker('p1', `|trial:${trialEnd}`) })], hasMore: false } },
      { method: 'GET', match: '/subscriptions/sub_1/payments', body: { data: [
        { id: 'pay_future', status: 'PENDING', dueDate: '2027-03-01' },
        { id: 'pay_first', status: 'PENDING', dueDate: '2027-02-01' },
      ], hasMore: false } },
      { method: 'PUT', match: '/payments/pay_first', body: {} },
      { method: 'PUT', match: '/subscriptions/sub_1', body: {} },
    ]);
    await new AsaasPaymentsAdapter(fetch).finishTrial('cus_1');
    expect(calls.some((c) => c.method === 'PUT' && c.url.includes('/payments/pay_first'))).toBe(true);
    expect(calls.some((c) => c.url.includes('/payments/pay_future'))).toBe(false);
    const subPut = calls.find((c) => c.method === 'PUT' && c.url.includes('/subscriptions/sub_1'))!;
    expect(subPut.body.externalReference).not.toContain('trial:');
  });

  it('L3: duplicate live subscriptions resolve to the paid one, deterministically', async () => {
    const { fetch } = mockFetch([
      { method: 'GET', match: '/subscriptions?customer=cus_1', body: { data: [
        sub('sub_unpaid', 'p2', { dateCreated: '2026-01-01' }),
        sub('sub_paid', 'p1', { dateCreated: '2026-02-01' }),
      ], hasMore: false } },
      { method: 'GET', match: '/subscriptions/sub_unpaid/payments', body: { data: [{ id: 'a', status: 'PENDING', dueDate: '2027-02-01' }], hasMore: false } },
      { method: 'GET', match: '/subscriptions/sub_paid/payments', body: { data: [{ id: 'b', status: 'RECEIVED', dueDate: '2027-01-01' }], hasMore: false } },
    ]);
    const state = await new AsaasPaymentsAdapter(fetch).fetchSubscriptionState({ customerRef: 'cus_1' });
    expect(state?.providerSubscriptionRef).toBe('sub_paid');
  });

  it('L4: fallback eventId distinguishes distinct events, dedupes redelivery; unknown event not ledgered', async () => {
    const { fetch } = mockFetch([]);
    const adapter = new AsaasPaymentsAdapter(fetch);
    const send = (payload: unknown) => adapter.receiveWebhook({
      rawBody: Buffer.from(JSON.stringify(payload)),
      headers: { 'asaas-access-token': 'webhook-secret' }, query: {},
    });
    const a = await send({ event: 'PAYMENT_OVERDUE', payment: { id: 'pay_1', customer: 'cus_1', externalReference: marker('p1') } });
    const a2 = await send({ event: 'PAYMENT_OVERDUE', payment: { id: 'pay_1', customer: 'cus_1', externalReference: marker('p1') } });
    const b = await send({ event: 'PAYMENT_OVERDUE', payment: { id: 'pay_1', customer: 'cus_1', value: 1, externalReference: marker('p1') } });
    expect(a.eventId).toBe(a2.eventId);
    expect(b.eventId).not.toBe(a.eventId);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const unknown = await send({ id: 'evt_9', event: 'PAYMENT_SOMETHING_NEW', payment: { id: 'pay_1', customer: 'cus_1', externalReference: marker('p1') } });
    expect(unknown.skipRecord).toBe(true);
    expect(unknown.events).toEqual([]);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
