import { describe, expect, it } from 'vitest';
import {
  ATTACHED_CAMPAIGN_APPROVAL_RESET,
  campaignAssignmentApprovalReset,
  DETACHED_CAMPAIGN_APPROVAL_RESET,
  NOT_REQUIRED_CAMPAIGN_APPROVAL_RESET,
} from './campaign-approval';

describe('campaignAssignmentApprovalReset', () => {
  it('clears approval state when detaching to no campaign', () => {
    expect(campaignAssignmentApprovalReset('campaign-1', null, 'DRAFT')).toEqual(
      DETACHED_CAMPAIGN_APPROVAL_RESET
    );
    expect(campaignAssignmentApprovalReset(null, null, 'QUEUE')).toEqual(
      DETACHED_CAMPAIGN_APPROVAL_RESET
    );
  });

  it('returns a draft attached to a campaign for fresh review', () => {
    expect(campaignAssignmentApprovalReset(null, 'campaign-1', 'DRAFT')).toEqual(
      ATTACHED_CAMPAIGN_APPROVAL_RESET
    );
  });

  it('returns a draft moved between campaigns for fresh review', () => {
    expect(
      campaignAssignmentApprovalReset('campaign-1', 'campaign-2', 'DRAFT')
    ).toEqual(ATTACHED_CAMPAIGN_APPROVAL_RESET);
  });

  it('keeps approval state when saving the same campaign', () => {
    expect(
      campaignAssignmentApprovalReset('campaign-1', 'campaign-1', 'DRAFT')
    ).toEqual({});
  });

  it('marks queued/failed posts attached to a campaign as approval not required (audit A2)', () => {
    // Null on a campaign post means an unapproved legacy draft and cannot
    // publish; a post scheduled outside the approval flow must say so.
    expect(campaignAssignmentApprovalReset(null, 'campaign-1', 'QUEUE')).toEqual(
      NOT_REQUIRED_CAMPAIGN_APPROVAL_RESET
    );
    expect(campaignAssignmentApprovalReset(null, 'campaign-1', 'ERROR')).toEqual(
      NOT_REQUIRED_CAMPAIGN_APPROVAL_RESET
    );
    expect(
      campaignAssignmentApprovalReset('campaign-1', 'campaign-1', 'QUEUE')
    ).toEqual({});
  });

  it('marks queued/failed posts moved between campaigns as not required, clears published', () => {
    expect(
      campaignAssignmentApprovalReset('campaign-1', 'campaign-2', 'PUBLISHED')
    ).toEqual(DETACHED_CAMPAIGN_APPROVAL_RESET);
    expect(
      campaignAssignmentApprovalReset('campaign-1', 'campaign-2', 'QUEUE')
    ).toEqual(NOT_REQUIRED_CAMPAIGN_APPROVAL_RESET);
    expect(
      campaignAssignmentApprovalReset('campaign-1', 'campaign-2', 'ERROR')
    ).toEqual(NOT_REQUIRED_CAMPAIGN_APPROVAL_RESET);
  });
});
