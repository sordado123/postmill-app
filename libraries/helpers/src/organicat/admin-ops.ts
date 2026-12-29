import { z } from 'zod';

// Organicat Phase 9 slice A core (F9-01 admin ops + F9-02 anti-abuse).
// Pure/deterministic: totals, coupon math, grant/impersonation validation and
// bulk-publishing detection. Persistence, audit and enforcement live in the
// service layer; nothing here talks to a payment vendor.

export const planTiers = ['STARTER', 'PRO', 'TEAM', 'AGENCY'] as const;
export type PlanTier = (typeof planTiers)[number];

const reason = (min = 8) =>
  z.string().trim().min(min, `Informe um motivo com pelo menos ${min} caracteres.`).max(500);

export const grantPlanSchema = z.object({
  tier: z.enum(planTiers),
  // Null/absent = concession without a scheduled end (still revocable).
  days: z.number().int().min(1).max(3650).nullable().optional(),
  reason: reason(),
});
export type GrantPlanInput = z.infer<typeof grantPlanSchema>;

export const expireGrantSchema = z.object({ reason: reason() });

export const impersonationSchema = z.object({
  targetUserId: z.string().trim().min(1),
  reason: reason(10),
  // Short by design: support access, not a standing back door.
  minutes: z.number().int().min(5).max(240).default(60),
});
export type ImpersonationInput = z.infer<typeof impersonationSchema>;

export function grantExpiry(now: Date, days: number | null | undefined): Date | null {
  return days ? new Date(now.getTime() + days * 86400000) : null;
}

export function impersonationExpiry(now: Date, minutes: number): Date {
  return new Date(now.getTime() + minutes * 60000);
}

// ---- Subscription classification & totals (F9-01) --------------------------

export interface SubscriptionLike {
  isTrailing?: boolean;
  organizationId: string;
  subscriptionTier: string;
  provider: string;
  period?: string | null;
  isLifetime?: boolean | null;
  trialEndsAt?: Date | null;
  gracePeriodEnd?: Date | null;
  cancelAt?: Date | null;
  deletedAt?: Date | null;
}

export type SubscriptionStatus =
  | 'LIFETIME' | 'TRIAL' | 'ACTIVE' | 'DELINQUENT'
  | 'CANCEL_SCHEDULED' | 'LAPSED' | 'NONE';

const CANCEL_SLACK_MS = 86400000;

export function classifySubscription(
  sub: SubscriptionLike | null | undefined,
  now: Date
): SubscriptionStatus {
  if (!sub || sub.deletedAt) return 'NONE';
  if (sub.isLifetime) return 'LIFETIME';
  // Manual trial/grant whose end passed: dead immediately (mirrors liveness).
  if (sub.provider === 'manual' && sub.trialEndsAt && sub.trialEndsAt <= now) return 'LAPSED';
  if (sub.gracePeriodEnd) {
    // A surviving grace marker means a failed charge not yet recovered:
    // inside the window it is delinquent-but-live, past it, lapsed.
    return sub.gracePeriodEnd >= now ? 'DELINQUENT' : 'LAPSED';
  }
  if (sub.cancelAt && sub.cancelAt.getTime() + CANCEL_SLACK_MS < now.getTime()) return 'LAPSED';
  // A time-limited manual grant shares the trial deadline column, but it is
  // neither a signup trial nor recurring revenue.
  if (sub.provider === 'manual' && sub.isTrailing === false && sub.trialEndsAt) return 'ACTIVE';
  if (sub.trialEndsAt && sub.trialEndsAt > now) return 'TRIAL';
  if (sub.cancelAt) return 'CANCEL_SCHEDULED';
  return 'ACTIVE';
}

export interface PlanPrices { monthCents: number; yearCents: number }

export interface AdminTotals {
  organizations: number;
  subscriptions: number;
  byStatus: Record<SubscriptionStatus, number>;
  byTier: Record<string, number>;
  /** Monthly recurring revenue (cents): live vendor-paid rows only.
   *  Trial, manual grants, lifetime and delinquent rows never inflate it. */
  mrrCents: number;
  /** Monthly value at risk in dunning (grace window still open). */
  delinquentCents: number;
  delinquentOrgIds: string[];
  trialOrgIds: string[];
}

const monthlyCents = (sub: SubscriptionLike, prices: Record<string, PlanPrices>) => {
  const plan = prices[sub.subscriptionTier];
  if (!plan) return 0;
  return sub.period === 'YEARLY' ? Math.round(plan.yearCents / 12) : plan.monthCents;
};

export function summarizeAdminTotals(
  organizationCount: number,
  subscriptions: SubscriptionLike[],
  prices: Record<string, PlanPrices>,
  now: Date
): AdminTotals {
  const byStatus: Record<SubscriptionStatus, number> = {
    LIFETIME: 0, TRIAL: 0, ACTIVE: 0, DELINQUENT: 0, CANCEL_SCHEDULED: 0, LAPSED: 0, NONE: 0,
  };
  const byTier: Record<string, number> = {};
  let mrrCents = 0;
  let delinquentCents = 0;
  const delinquentOrgIds: string[] = [];
  const trialOrgIds: string[] = [];
  for (const sub of subscriptions) {
    const status = classifySubscription(sub, now);
    byStatus[status] += 1;
    if (status !== 'NONE' && status !== 'LAPSED') {
      byTier[sub.subscriptionTier] = (byTier[sub.subscriptionTier] ?? 0) + 1;
    }
    if ((status === 'ACTIVE' || status === 'CANCEL_SCHEDULED') && sub.provider !== 'manual') {
      mrrCents += monthlyCents(sub, prices);
    }
    if (status === 'DELINQUENT') {
      delinquentCents += monthlyCents(sub, prices);
      delinquentOrgIds.push(sub.organizationId);
    }
    if (status === 'TRIAL') trialOrgIds.push(sub.organizationId);
  }
  byStatus.NONE = Math.max(0, organizationCount - subscriptions.length);
  return {
    organizations: organizationCount,
    subscriptions: subscriptions.length,
    byStatus, byTier, mrrCents, delinquentCents, delinquentOrgIds, trialOrgIds,
  };
}

// ---- Coupons (F9-01) --------------------------------------------------------

export const couponSchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9_-]{2,39}$/, 'Código inválido.'),
  kind: z.enum(['PERCENT', 'FIXED']),
  // PERCENT: 1–100. FIXED: centavos.
  value: z.number().int().positive(),
  tier: z.enum(planTiers).nullable().optional(),
  maxRedemptions: z.number().int().min(1).max(100000).nullable().optional(),
  validFrom: z.coerce.date().nullable().optional(),
  validUntil: z.coerce.date().nullable().optional(),
}).superRefine((c, ctx) => {
  if (c.kind === 'PERCENT' && c.value > 100) {
    ctx.addIssue({ code: 'custom', path: ['value'], message: 'Percentual máximo é 100.' });
  }
  if (c.validFrom && c.validUntil && c.validUntil <= c.validFrom) {
    ctx.addIssue({ code: 'custom', path: ['validUntil'], message: 'Validade final deve ser depois da inicial.' });
  }
});
export type CouponInput = z.infer<typeof couponSchema>;

export interface CouponLike {
  code: string;
  kind: string;
  value: number;
  tier?: string | null;
  maxRedemptions?: number | null;
  redeemedCount: number;
  validFrom?: Date | null;
  validUntil?: Date | null;
  active: boolean;
}

export type CouponVerdict =
  | { ok: true; discountCents: number; finalCents: number }
  | { ok: false; error: string };

export function evaluateCoupon(
  coupon: CouponLike | null | undefined,
  opts: { tier: string; priceCents: number; now: Date; alreadyRedeemedByOrg: boolean }
): CouponVerdict {
  if (!coupon || !coupon.active) return { ok: false, error: 'Cupom inválido ou desativado.' };
  if (coupon.validFrom && opts.now < coupon.validFrom) return { ok: false, error: 'Cupom ainda não está vigente.' };
  if (coupon.validUntil && opts.now > coupon.validUntil) return { ok: false, error: 'Cupom expirado.' };
  if (coupon.tier && coupon.tier !== opts.tier) return { ok: false, error: 'Cupom não vale para este plano.' };
  if (opts.alreadyRedeemedByOrg) return { ok: false, error: 'Esta organização já usou o cupom.' };
  if (coupon.maxRedemptions != null && coupon.redeemedCount >= coupon.maxRedemptions) {
    return { ok: false, error: 'Cupom esgotado.' };
  }
  const raw = coupon.kind === 'PERCENT'
    ? Math.floor((opts.priceCents * coupon.value) / 100)
    : coupon.value;
  const discountCents = Math.min(Math.max(0, raw), opts.priceCents);
  return { ok: true, discountCents, finalCents: opts.priceCents - discountCents };
}

// ---- Bulk-publishing anti-abuse (F9-02) -------------------------------------
// Agency peaks are legitimate: a month of content scheduled in one sitting is
// normal. Detection therefore looks at *publishing* velocity per hour and at
// identical-content repetition, with warn well before containment, and the
// warn/contain thresholds scale with the plan's monthly post quota.

export interface BulkSignals {
  /** Posts created or due to publish in the last hour, whole org. */
  orgLastHour: number;
  /** Busiest single channel in the last hour. */
  channelLastHour: number;
  channelId?: string | null;
  /** Largest group of identical content in the last hour. */
  identicalLastHour: number;
  /** Plan quota (posts/month); agency plans get proportionally more headroom. */
  postsPerMonth: number;
}

export type AbuseLevel = 'NONE' | 'WARN' | 'CONTAIN';

export interface AbuseVerdict {
  level: AbuseLevel;
  reasons: string[];
  thresholds: { warnOrg: number; containOrg: number; warnChannel: number; containChannel: number };
}

export function evaluateBulkPublishing(s: BulkSignals): AbuseVerdict {
  // Baseline (small plan): warn 60/h org, contain 150/h. A 3000-post agency
  // plan scales to warn 180/h, contain 450/h — batch scheduling stays free.
  const scale = Math.max(1, Math.min(4, Math.floor(s.postsPerMonth / 500)));
  const thresholds = {
    warnOrg: 60 * scale,
    containOrg: 150 * scale,
    warnChannel: 30 * scale,
    containChannel: 80 * scale,
  };
  const reasons: string[] = [];
  let level: AbuseLevel = 'NONE';
  const raise = (next: AbuseLevel, why: string) => {
    reasons.push(why);
    if (next === 'CONTAIN' || level === 'NONE') level = next;
  };
  if (s.orgLastHour > thresholds.containOrg) {
    raise('CONTAIN', `${s.orgLastHour} publicações na última hora na organização (limite ${thresholds.containOrg}).`);
  } else if (s.orgLastHour > thresholds.warnOrg) {
    raise('WARN', `${s.orgLastHour} publicações na última hora na organização (aviso acima de ${thresholds.warnOrg}).`);
  }
  if (s.channelLastHour > thresholds.containChannel) {
    raise('CONTAIN', `${s.channelLastHour} publicações na última hora em um canal (limite ${thresholds.containChannel}).`);
  } else if (s.channelLastHour > thresholds.warnChannel) {
    raise('WARN', `${s.channelLastHour} publicações na última hora em um canal (aviso acima de ${thresholds.warnChannel}).`);
  }
  // Identical repetition is the spam signature even at modest volume.
  if (s.identicalLastHour >= 20) {
    raise('CONTAIN', `${s.identicalLastHour} publicações idênticas na última hora.`);
  } else if (s.identicalLastHour >= 10) {
    raise('WARN', `${s.identicalLastHour} publicações idênticas na última hora.`);
  }
  return { level, reasons, thresholds };
}

/** Containment window: long enough to stop a flood, short enough that a
 *  false positive self-heals; an operator review can release it earlier. */
export const CONTAINMENT_MINUTES = 60;

export function containmentActive(
  containmentUntil: Date | null | undefined,
  status: string,
  now: Date
): boolean {
  return status === 'OPEN' && !!containmentUntil && containmentUntil > now;
}
