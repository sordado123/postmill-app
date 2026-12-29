import type { Prisma, State } from '@prisma/client';

// Campaign draft approval state has no meaning once a post leaves its
// campaign. Every detach path clears these fields alongside campaignId so a
// detached draft cannot keep a stale pending/approved/rejected status.
export const DETACHED_CAMPAIGN_APPROVAL_RESET = {
  approvalStatus: null,
  approvedById: null,
  approvedAt: null,
  clientApprovedBy: null,
  clientApprovedAt: null,
  clientChangesRequestedBy: null,
  clientChangesRequestedAt: null,
  clientChangeNote: null,
} satisfies Prisma.PostUpdateManyMutationInput;

// Attaching a detached draft (or moving one to another campaign) starts a fresh
// review for the destination campaign. Any approval state from the previous
// campaign is historical and must not satisfy the destination's approval gate.
export const ATTACHED_CAMPAIGN_APPROVAL_RESET = {
  ...DETACHED_CAMPAIGN_APPROVAL_RESET,
  approvalStatus: 'pending',
} satisfies Prisma.PostUpdateManyMutationInput;

/**
 * Audit 2026-12-28 (channels A2): a campaign post that never entered the
 * draft-approval flow — scheduled directly, created by the pilot, or tagged
 * into a campaign while already queued/failed — carries this explicit marker
 * instead of null. Null on a campaign post now unambiguously means a legacy
 * draft that was never approved, and the publish claim refuses it.
 */
export const APPROVAL_NOT_REQUIRED = 'not_required';

export const NOT_REQUIRED_CAMPAIGN_APPROVAL_RESET = {
  ...DETACHED_CAMPAIGN_APPROVAL_RESET,
  approvalStatus: APPROVAL_NOT_REQUIRED,
} satisfies Prisma.PostUpdateManyMutationInput;

/**
 * Approval-field reset for a campaign assignment change. Detaching clears the
 * whole approval state. Assigning a draft to a different campaign, including
 * attaching a detached draft, returns it to pending and clears its reviewer
 * fields so the destination campaign must review it. A queued/failed post
 * attached to (or moved between) campaigns was already scheduled outside the
 * approval flow, so it gets the explicit 'not_required' marker — never null,
 * which the publish claim now treats as an unapproved legacy draft (A2).
 * Published/publishing posts keep the plain clear: approval no longer gates
 * anything for them and they must not display as pending.
 */
export function campaignAssignmentApprovalReset(
  previousCampaignId: string | null | undefined,
  nextCampaignId: string | null,
  state: State | null | undefined
): Prisma.PostUpdateManyMutationInput {
  if (nextCampaignId === null) {
    return DETACHED_CAMPAIGN_APPROVAL_RESET;
  }
  if (state === 'DRAFT') {
    return previousCampaignId !== nextCampaignId
      ? ATTACHED_CAMPAIGN_APPROVAL_RESET
      : {};
  }
  if (state === 'QUEUE' || state === 'ERROR') {
    return previousCampaignId === nextCampaignId
      ? {}
      : NOT_REQUIRED_CAMPAIGN_APPROVAL_RESET;
  }
  if (previousCampaignId && previousCampaignId !== nextCampaignId) {
    return DETACHED_CAMPAIGN_APPROVAL_RESET;
  }
  return {};
}
