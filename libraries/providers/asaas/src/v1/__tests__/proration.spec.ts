import { describe, expect, it } from 'vitest';
import { quoteProration } from '../proration';

const start = new Date('2026-12-01T12:00:00Z');
const end = new Date('2026-12-31T12:00:00Z'); // 30 days

describe('quoteProration (F1-08 policy defaults)', () => {
  it('mid-cycle upgrade charges the remaining fraction of the difference', () => {
    // Half the period left: Essencial R$49 -> Profissional R$149.
    const q = quoteProration({
      currentAmountCents: 4900,
      newAmountCents: 14900,
      periodStart: start,
      periodEnd: end,
      now: new Date('2026-12-16T12:00:00Z'),
      samePeriod: true,
    });
    expect(q).toMatchObject({
      creditCents: 2450,
      newPlanCents: 7450,
      amountDueCents: 5000,
      remainingDays: 15,
      totalDays: 30,
    });
  });

  it('rounds each leg half-up to centavos, then subtracts', () => {
    const q = quoteProration({
      currentAmountCents: 4900,
      newAmountCents: 14900,
      periodStart: start,
      periodEnd: end,
      now: new Date('2026-12-30T12:00:00Z'), // 1/30 left
      samePeriod: true,
    });
    expect(q.creditCents).toBe(163); // 4900/30 = 163.33
    expect(q.newPlanCents).toBe(497); // 14900/30 = 496.67
    expect(q.amountDueCents).toBe(334);
  });

  it('period switch charges full new period minus unused credit', () => {
    const q = quoteProration({
      currentAmountCents: 4900,
      newAmountCents: 49000, // yearly Essencial
      periodStart: start,
      periodEnd: end,
      now: new Date('2026-12-16T12:00:00Z'),
      samePeriod: false,
    });
    expect(q.amountDueCents).toBe(49000 - 2450);
  });

  it('never charges negative: downgrade-shaped input clamps to zero', () => {
    const q = quoteProration({
      currentAmountCents: 14900,
      newAmountCents: 4900,
      periodStart: start,
      periodEnd: end,
      now: new Date('2026-12-16T12:00:00Z'),
      samePeriod: true,
    });
    expect(q.amountDueCents).toBe(0);
  });

  it('at period end nothing is due; before start the full difference is due', () => {
    const atEnd = quoteProration({
      currentAmountCents: 4900, newAmountCents: 14900,
      periodStart: start, periodEnd: end, now: end, samePeriod: true,
    });
    expect(atEnd.amountDueCents).toBe(0);
    const before = quoteProration({
      currentAmountCents: 4900, newAmountCents: 14900,
      periodStart: start, periodEnd: end,
      now: new Date('2026-11-01T12:00:00Z'), samePeriod: true,
    });
    expect(before.amountDueCents).toBe(10000);
  });
});
