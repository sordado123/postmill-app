/**
 * Organicat plan-change proration policy (F1-08, decision D08 still open —
 * these parameters are the proposed defaults for João to confirm, not a
 * silently invented commercial policy):
 *
 * - Upgrade (same billing period): immediate, charged today for the
 *   remaining fraction of the current period:
 *   `round(newPrice * remaining/total) - round(oldPrice * remaining/total)`.
 *   The unused part of the old plan is the credit; no refund is issued.
 * - Period switch (monthly -> yearly): charged today the full new period
 *   price minus the unused credit of the current period; the cycle restarts
 *   on payment. Yearly -> monthly is a downgrade-like change and is deferred
 *   to renewal by the orchestrator (no charge, no credit/refund today).
 * - Downgrade: deferred to renewal, no charge and no credit today.
 * - Trial: no charge today; the new price applies from the first payment.
 * - Day count is actual time (milliseconds) between period start/end, not
 *   30-day months. Money is integer centavos; each leg is rounded half-up
 *   (Math.round) independently, then subtracted, so the preview the customer
 *   confirms is exactly the amount charged. Amount due is never negative:
 *   a negative result is credit the policy does not pay out (D08).
 */
export const PRORATION_POLICY = {
  upgrade: 'immediate-prorated-charge',
  downgrade: 'deferred-to-renewal-no-credit',
  periodSwitchUp: 'full-new-period-minus-unused-credit',
  trial: 'applies-at-first-payment',
  dayCount: 'actual',
  rounding: 'half-up-centavos-per-leg',
  negativeDue: 'clamped-to-zero-no-refund',
} as const;

export interface ProrationInput {
  /** What the customer paid for the current period, centavos. */
  currentAmountCents: number;
  /** Full price of the target plan for the target period, centavos. */
  newAmountCents: number;
  periodStart: Date;
  periodEnd: Date;
  now: Date;
  /** True when only the tier changes; false for a period switch. */
  samePeriod: boolean;
}

export interface ProrationQuote {
  /** Charge today, centavos, never negative. */
  amountDueCents: number;
  /** Unused value of the current plan, centavos. */
  creditCents: number;
  /** Value of the new plan for the remaining time (or full period switch). */
  newPlanCents: number;
  remainingDays: number;
  totalDays: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function quoteProration(input: ProrationInput): ProrationQuote {
  const totalMs = Math.max(0, input.periodEnd.getTime() - input.periodStart.getTime());
  const remainingMs = Math.min(
    totalMs,
    Math.max(0, input.periodEnd.getTime() - input.now.getTime()),
  );
  const fraction = totalMs > 0 ? remainingMs / totalMs : 0;
  const creditCents = Math.round(input.currentAmountCents * fraction);
  const newPlanCents = input.samePeriod
    ? Math.round(input.newAmountCents * fraction)
    : input.newAmountCents;
  return {
    amountDueCents: Math.max(0, newPlanCents - creditCents),
    creditCents,
    newPlanCents,
    remainingDays: Math.ceil(remainingMs / DAY_MS),
    totalDays: Math.ceil(totalMs / DAY_MS),
  };
}
