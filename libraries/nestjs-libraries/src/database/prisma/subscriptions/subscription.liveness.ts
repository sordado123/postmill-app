import { TRIAL_DAYS } from './pricing';
/** Slack after `cancelAt` before a row counts as lapsed — the same day the expiry cron waits. */
export const CANCEL_AT_SLACK_MS = 24 * 60 * 60 * 1000;

export interface SubscriptionLivenessColumns {
  gracePeriodEnd?: Date | null;
  trialEndsAt?: Date | null;
  provider?: string;
  cancelAt?: Date | null;
  deletedAt?: Date | null;
}

/**
 * A subscription row still entitles its org: it exists, is not soft-deleted, its
 * dunning grace window (if any) has not lapsed, and its scheduled end (if any) is
 * not more than a day in the past. A period-end-cancelled row is live until then.
 * The single liveness rule for dashboard billing gates
 * (`PermissionsService.getPackageOptions`), public API credential auth, and the
 * channel-enable cap; never asks the vendor.
 */
export function isSubscriptionLive(
  sub: SubscriptionLivenessColumns | null | undefined,
  now: Date = new Date()
): boolean {
  if (!sub || sub.deletedAt) return false;
  if (sub.provider === 'manual' && sub.trialEndsAt && sub.trialEndsAt.getTime() <= now.getTime()) return false;
  if (sub.gracePeriodEnd && sub.gracePeriodEnd.getTime() < now.getTime()) return false;
  if (sub.cancelAt && sub.cancelAt.getTime() + CANCEL_AT_SLACK_MS < now.getTime()) return false;
  return true;
}

/**
 * Organicat read-only state (F1-10): with billing on, an org whose
 * subscription is not live — never subscribed, trial/period ended past the
 * cancelAt slack, or dunning grace lapsed — may read and export its own
 * data, manage billing and exercise data rights, but may not create, edit,
 * automate or publish through any entry point. Callers gate on
 * `billingEnabled()` first: self-hosted deployments are never read-only.
 * There is no free tier in the Organicat catalog (Essencial is paid), so
 * the fork's STARTER fallback limits must not read as a usable free plan.
 */
export function isOrgReadOnly(
  sub: SubscriptionLivenessColumns | null | undefined,
  now: Date = new Date()
): boolean {
  return !isSubscriptionLive(sub, now);
}

/** Local trial created atomically with a new workspace, without a vendor call. */
export function newOrganicatTrial(start = new Date()) {
  const end = new Date(start.getTime() + TRIAL_DAYS * 86400000);
  return { provider: 'manual', subscriptionTier: 'PRO' as const, totalChannels: 10,
    trialEndsAt: end, cancelAt: end };
}
