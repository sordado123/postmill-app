import { describe, expect, it } from 'vitest';
import {
  GRACE_PERIOD_DAYS,
  PLAN_CURRENCY,
  PLAN_DISPLAY_NAMES,
  TRIAL_DAYS,
  pricing,
} from './pricing';

// Organicat commercial contract (F1-01): BRL plans, BYOK, 14-day trial
// without a card, 5-day dunning grace. Decided by João on 2026-12-28:
// yearly = 10x monthly, sold from launch (no env gate); Agência 3,000
// and Agência+ 10,000 posts/month (real quotas, never "unlimited").
describe('Organicat plan catalog', () => {
  it('prices in BRL with Brazilian display names', () => {
    expect(PLAN_CURRENCY).toBe('brl');
    expect(PLAN_DISPLAY_NAMES).toEqual({
      STARTER: 'Essencial',
      PRO: 'Profissional',
      TEAM: 'Agência',
      AGENCY: 'Agência+',
    });
    expect(pricing.STARTER.month_price).toBe(49);
    expect(pricing.PRO.month_price).toBe(149);
    expect(pricing.TEAM.month_price).toBe(399);
    expect(pricing.AGENCY.month_price).toBe(799);
  });

  it('carries the contracted channel/post/user/storage quotas', () => {
    expect(pricing.STARTER).toMatchObject({ channel: 3, posts_per_month: 100, team_members: 1, storage_gb: 2 });
    expect(pricing.PRO).toMatchObject({ channel: 10, posts_per_month: 1000, team_members: 3, storage_gb: 20, campaigns: true });
    expect(pricing.TEAM).toMatchObject({ channel: 30, posts_per_month: 3000, team_members: 10, storage_gb: 100 });
    expect(pricing.AGENCY).toMatchObject({ channel: 100, posts_per_month: 10000, team_members: 25, storage_gb: 300, api: true });
  });

  it('yearly is 10x monthly on every tier (sold from launch, no gate)', () => {
    for (const plan of Object.values(pricing)) {
      expect(plan.year_price).toBe(plan.month_price * 10);
    }
    expect(pricing.STARTER.year_price).toBe(490);
    expect(pricing.PRO.year_price).toBe(1490);
    expect(pricing.TEAM.year_price).toBe(3990);
    expect(pricing.AGENCY.year_price).toBe(7990);
  });

  it('Agência/Agência+ posts quotas are decided numbers, no TBD status', () => {
    expect(pricing.TEAM.posts_per_month).toBe(3000);
    expect(pricing.AGENCY.posts_per_month).toBe(10000);
    for (const plan of Object.values(pricing)) {
      expect(plan).not.toHaveProperty('posts_per_month_status');
    }
  });

  it('gates approvals/PDF/external link per contract (D06a inheritance)', () => {
    expect(pricing.STARTER).toMatchObject({ approvals: false, pdf_reports: false, external_link: false });
    expect(pricing.PRO).toMatchObject({ approvals: true, pdf_reports: false, external_link: false });
    expect(pricing.TEAM).toMatchObject({ approvals: true, pdf_reports: true, external_link: true });
    expect(pricing.AGENCY).toMatchObject({ approvals: true, pdf_reports: true, external_link: true });
  });

  it('gates F5/F7 from Profissional and F6/F8-agency from Agência (decision 2026-12-28)', () => {
    expect(pricing.STARTER).toMatchObject({ intelligence: false, pilot: false, studio: false, agency: false });
    expect(pricing.PRO).toMatchObject({ intelligence: true, pilot: true, studio: false, agency: false });
    expect(pricing.TEAM).toMatchObject({ intelligence: true, pilot: true, studio: true, agency: true });
    expect(pricing.AGENCY).toMatchObject({ intelligence: true, pilot: true, studio: true, agency: true });
  });

  it('trial is 14 days and dunning grace is 5 days', () => {
    expect(TRIAL_DAYS).toBe(14);
    expect(GRACE_PERIOD_DAYS).toBe(5);
  });
});
