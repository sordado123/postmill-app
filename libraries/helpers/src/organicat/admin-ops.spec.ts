import { describe, expect, it } from 'vitest';
import {
  classifySubscription, containmentActive, couponSchema, evaluateBulkPublishing,
  evaluateCoupon, grantExpiry, grantPlanSchema, impersonationExpiry,
  impersonationSchema, summarizeAdminTotals,
} from './admin-ops';

const now = new Date('2026-12-28T12:00:00Z');
const prices = {
  STARTER: { monthCents: 4900, yearCents: 49000 },
  PRO: { monthCents: 14900, yearCents: 149000 },
  TEAM: { monthCents: 39900, yearCents: 399000 },
  AGENCY: { monthCents: 79900, yearCents: 799000 },
};
const sub = (over: Record<string, unknown> = {}) => ({
  organizationId: 'org-1', subscriptionTier: 'PRO', provider: 'asaas', period: 'MONTHLY', ...over,
}) as any;

describe('classifySubscription', () => {
  it('distinguishes a temporary grant from a card-free trial until its exact deadline', () => {
    const grant = sub({ provider: 'manual', trialEndsAt: new Date(+now + 1000), isTrailing: false });
    expect(classifySubscription(grant, now)).toBe('ACTIVE');
    expect(classifySubscription({ ...grant, isTrailing: true }, now)).toBe('TRIAL');
    expect(classifySubscription(grant, grant.trialEndsAt)).toBe('LAPSED');
  });
  it('separa trial, ativa, inadimplente, cancelamento agendado e expirada', () => {
    expect(classifySubscription(null, now)).toBe('NONE');
    expect(classifySubscription(sub({ trialEndsAt: new Date(now.getTime() + 86400000) }), now)).toBe('TRIAL');
    expect(classifySubscription(sub(), now)).toBe('ACTIVE');
    expect(classifySubscription(sub({ gracePeriodEnd: new Date(now.getTime() + 86400000) }), now)).toBe('DELINQUENT');
    expect(classifySubscription(sub({ gracePeriodEnd: new Date(now.getTime() - 1000) }), now)).toBe('LAPSED');
    expect(classifySubscription(sub({ cancelAt: new Date(now.getTime() + 86400000) }), now)).toBe('CANCEL_SCHEDULED');
    expect(classifySubscription(sub({ provider: 'manual', trialEndsAt: new Date(now.getTime() - 1000) }), now)).toBe('LAPSED');
    expect(classifySubscription(sub({ isLifetime: true }), now)).toBe('LIFETIME');
  });
});

describe('summarizeAdminTotals', () => {
  it('MRR só conta pagante vivo; trial/concessão/inadimplente ficam fora', () => {
    const totals = summarizeAdminTotals(6, [
      sub({ organizationId: 'a' }), // PRO mensal pago
      sub({ organizationId: 'b', subscriptionTier: 'STARTER', period: 'YEARLY' }),
      sub({ organizationId: 'c', trialEndsAt: new Date(now.getTime() + 86400000) }),
      sub({ organizationId: 'd', provider: 'manual' }), // concessão
      sub({ organizationId: 'e', gracePeriodEnd: new Date(now.getTime() + 86400000) }),
    ], prices, now);
    expect(totals.mrrCents).toBe(14900 + Math.round(49000 / 12));
    expect(totals.delinquentCents).toBe(14900);
    expect(totals.delinquentOrgIds).toEqual(['e']);
    expect(totals.trialOrgIds).toEqual(['c']);
    expect(totals.byStatus.NONE).toBe(1);
    expect(totals.byTier.PRO).toBe(4);
  });
});

describe('cupons', () => {
  const coupon = { code: 'BEMVINDO20', kind: 'PERCENT', value: 20, redeemedCount: 0, active: true };
  it('calcula desconto percentual e fixo sem ficar negativo', () => {
    expect(evaluateCoupon(coupon, { tier: 'PRO', priceCents: 14900, now, alreadyRedeemedByOrg: false }))
      .toEqual({ ok: true, discountCents: 2980, finalCents: 11920 });
    expect(evaluateCoupon({ ...coupon, kind: 'FIXED', value: 999999 }, { tier: 'PRO', priceCents: 4900, now, alreadyRedeemedByOrg: false }))
      .toEqual({ ok: true, discountCents: 4900, finalCents: 0 });
  });
  it('recusa expirado, esgotado, plano errado e reuso pela mesma org', () => {
    const opts = { tier: 'PRO', priceCents: 14900, now, alreadyRedeemedByOrg: false };
    expect(evaluateCoupon({ ...coupon, validUntil: new Date(now.getTime() - 1) }, opts).ok).toBe(false);
    expect(evaluateCoupon({ ...coupon, maxRedemptions: 3, redeemedCount: 3 }, opts).ok).toBe(false);
    expect(evaluateCoupon({ ...coupon, tier: 'AGENCY' }, opts).ok).toBe(false);
    expect(evaluateCoupon(coupon, { ...opts, alreadyRedeemedByOrg: true }).ok).toBe(false);
    expect(evaluateCoupon(null, opts).ok).toBe(false);
  });
  it('schema normaliza código e barra percentual > 100', () => {
    expect(couponSchema.parse({ code: 'abc-10', kind: 'PERCENT', value: 10 }).code).toBe('ABC-10');
    expect(couponSchema.safeParse({ code: 'ABC10', kind: 'PERCENT', value: 101 }).success).toBe(false);
  });
});

describe('concessão e impersonação exigem motivo e prazo', () => {
  it('valida motivo/prazo e calcula expiração', () => {
    expect(grantPlanSchema.safeParse({ tier: 'PRO', days: 30, reason: 'curto' }).success).toBe(false);
    expect(grantPlanSchema.parse({ tier: 'PRO', days: 30, reason: 'cortesia comercial aprovada' }).days).toBe(30);
    expect(grantExpiry(now, 30)?.toISOString()).toBe('2027-01-27T12:00:00.000Z');
    expect(grantExpiry(now, null)).toBeNull();
    expect(impersonationSchema.safeParse({ targetUserId: 'u1', reason: 'oi' }).success).toBe(false);
    expect(impersonationSchema.parse({ targetUserId: 'u1', reason: 'suporte ao cliente #123' }).minutes).toBe(60);
    expect(impersonationSchema.safeParse({ targetUserId: 'u1', reason: 'suporte ao cliente #123', minutes: 9999 }).success).toBe(false);
    expect(impersonationExpiry(now, 60).getTime() - now.getTime()).toBe(3600000);
  });
});

describe('publicação em massa (F9-02)', () => {
  const base = { orgLastHour: 0, channelLastHour: 0, identicalLastHour: 0, postsPerMonth: 100 };
  it('pico legítimo de agência não dispara', () => {
    // Agência+ agendando o mês: 150/h na org é rotina, não abuso.
    const v = evaluateBulkPublishing({ ...base, orgLastHour: 150, channelLastHour: 60, postsPerMonth: 3000 });
    expect(v.level).toBe('NONE');
  });
  it('avisa antes de conter e contém inundação/repetição idêntica', () => {
    expect(evaluateBulkPublishing({ ...base, orgLastHour: 61 }).level).toBe('WARN');
    expect(evaluateBulkPublishing({ ...base, orgLastHour: 151 }).level).toBe('CONTAIN');
    expect(evaluateBulkPublishing({ ...base, channelLastHour: 81 }).level).toBe('CONTAIN');
    expect(evaluateBulkPublishing({ ...base, identicalLastHour: 10 }).level).toBe('WARN');
    expect(evaluateBulkPublishing({ ...base, identicalLastHour: 20 }).level).toBe('CONTAIN');
    expect(evaluateBulkPublishing({ ...base, orgLastHour: 151 }).reasons[0]).toContain('151');
  });
  it('contenção só vale aberta e dentro da janela', () => {
    expect(containmentActive(new Date(now.getTime() + 60000), 'OPEN', now)).toBe(true);
    expect(containmentActive(new Date(now.getTime() + 60000), 'RELEASED', now)).toBe(false);
    expect(containmentActive(new Date(now.getTime() - 1), 'OPEN', now)).toBe(false);
  });
});
