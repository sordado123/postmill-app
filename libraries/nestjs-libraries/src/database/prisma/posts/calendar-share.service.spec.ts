import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { createHash, createHmac } from 'crypto';
import { AuthService } from '@postmill-ai/helpers/auth/auth.service';
import { CalendarShareService } from './calendar-share.service';

// M11 signed reference: base64url(id).revision.hmac — resolvable by id.
const referenceFor = (id: string, revision = 0) => Buffer.from(id).toString('base64url') + '.' + revision + '.' + createHmac('sha256', 'secret-token').update(`${id}:${revision}`).digest('base64url');
const publicPosts = (posts: unknown[], truncated = false) => ({ posts, truncated });
const postReference = () => referenceFor('post-1');

const future = () => new Date(Date.now() + 86400000);
const share = (overrides: Record<string, unknown> = {}) => ({
  id: 'share-1',
  organizationId: 'org-1',
  scope: 'ALL',
  scopeKey: 'all',
  campaignId: null,
  brandId: null,
  token: 'secret-token',
  enabled: true,
  approvalsEnabled: true,
  expiresAt: future(),
  campaign: null,
  brand: null,
  organization: { pausedAt: null },
  ...overrides,
});
const post = (overrides: Record<string, unknown> = {}) => ({
  id: 'post-1',
  group: 'group-1',
  contentRevision: 0,
  intervalInDays: null,
  campaignId: 'campaign-1',
  content: '<p>Hello <strong>client</strong></p><script>alert(1)</script>',
  image: JSON.stringify([{ path: '/uploads/image.png?access_token=secret' }]),
  publishDate: new Date('2026-12-10T12:00:00.000Z'),
  state: 'DRAFT',
  approvalStatus: 'pending',
  pausedAt: null,
  clientApprovedBy: null,
  clientApprovedAt: null,
  clientChangesRequestedBy: null,
  clientChangesRequestedAt: null,
  clientChangeNote: null,
  integration: {
    providerIdentifier: 'instagram',
    name: 'Sunny Bakery',
    picture: 'https://cdn.example.test/avatar.png?token=secret',
    token: 'must-not-leak',
    refreshToken: 'must-not-leak',
  },
  organizationId: 'org-1',
  ...overrides,
});

describe('CalendarShareService', () => {
  let repository: Record<string, ReturnType<typeof vi.fn>>;
  let campaigns: { get: ReturnType<typeof vi.fn> };
  let brands: { getBrandOwnedStrict: ReturnType<typeof vi.fn> };
  let audit: { create: ReturnType<typeof vi.fn> };
  let service: CalendarShareService;

  beforeEach(() => {
    repository = {
      findShare: vi.fn().mockResolvedValue(null),
      findActiveByToken: vi.fn().mockResolvedValue(share()),
      createShareIfAbsent: vi.fn(),
      updateShare: vi.fn(),
      rotateTokenIfDisabled: vi.fn(),
      disableShare: vi.fn(),
      listPublicPosts: vi.fn().mockResolvedValue(publicPosts([])),
      publicThreadItems: vi.fn().mockResolvedValue([]),
      findPendingReviewPost: vi.fn().mockImplementation(async (_share, id, revision) => ({ id, campaignId: 'campaign-1', contentRevision: revision, campaign: { name: 'Launch' } })),
      transitionReview: vi.fn().mockResolvedValue({ count: 1 }),
    };
    campaigns = { get: vi.fn().mockResolvedValue({ id: 'campaign-1', name: 'Launch' }) };
    brands = { getBrandOwnedStrict: vi.fn().mockResolvedValue({ id: 'brand-1', name: 'Sunny' }) };
    audit = { create: vi.fn().mockResolvedValue({}) };
    service = new CalendarShareService(repository as any, campaigns as any, brands as any, audit as any);
  });

  it('creates a CSPRNG token with approval opt-in and safe management defaults', async () => {
    repository.createShareIfAbsent.mockImplementation(async (_target, data) => share({ ...data }));

    const result = await service.saveShare('org-1', { scope: 'ALL' });
    const [target, input] = repository.createShareIfAbsent.mock.calls[0];
    expect(target).toEqual({
      organizationId: 'org-1', scope: 'ALL', scopeKey: 'all', campaignId: null, brandId: null,
    });
    // B3: stored encrypted + hash; the management result shows the link.
    expect(input.token).toMatch(/^v2:/);
    expect(AuthService.fixedDecryption(input.token)).toMatch(/^[0-9a-f]{64}$/);
    expect(input.tokenHash).toBe(createHash('sha256').update(AuthService.fixedDecryption(input.token)).digest('hex'));
    expect(result.token).toBe(AuthService.fixedDecryption(input.token));
    expect(input.enabled).toBe(true);
    expect(input.approvalsEnabled).toBe(false);
    expect(input.expiresAt.getTime()).toBeGreaterThan(Date.now() + 6 * 86400000);
    expect(result).not.toHaveProperty('organizationId');
    expect(result).not.toHaveProperty('scopeKey');
  });

  it('reuses the token for settings updates and rotates it on re-enable', async () => {
    repository.findShare.mockResolvedValue(share({ enabled: true }));
    repository.updateShare.mockImplementation(async (_org, _key, data) => share({ ...data }));

    await service.saveShare('org-1', { scope: 'ALL', enabled: true });
    // Legacy plaintext row is upgraded in place: same link, stored encrypted.
    const upgrade = repository.updateShare.mock.calls[0][2];
    expect(AuthService.fixedDecryption(upgrade.token)).toBe('secret-token');
    expect(upgrade.tokenHash).toBe(createHash('sha256').update('secret-token').digest('hex'));
    expect(repository.rotateTokenIfDisabled).not.toHaveBeenCalled();

    repository.findShare.mockResolvedValue(share({ enabled: false }));
    repository.rotateTokenIfDisabled.mockImplementation(async (_org, _key, data) => share({ ...data }));
    await service.saveShare('org-1', { scope: 'ALL', enabled: true });
    const rotated = repository.rotateTokenIfDisabled.mock.calls[0][2].token;
    expect(rotated).toMatch(/^v2:/);
    expect(AuthService.fixedDecryption(rotated)).toMatch(/^[0-9a-f]{64}$/);
    expect(AuthService.fixedDecryption(rotated)).not.toBe('secret-token');
  });

  it('keeps a link revoked when a dialog save (enabled: true) interleaves with a disable', async () => {
    let stored = share({ enabled: true });
    repository.findShare.mockImplementationOnce(async () => {
      const read = { ...stored };
      stored = { ...stored, enabled: false };
      return read;
    });
    repository.findShare.mockImplementation(async () => stored);
    repository.updateShare.mockImplementation(async (_org, _key, data) => {
      stored = { ...stored, ...data };
      return stored;
    });

    const result = await service.saveShare('org-1', { scope: 'ALL', enabled: true, approvalsEnabled: true });

    expect(repository.updateShare.mock.calls[0][2]).not.toHaveProperty('enabled');
    expect(stored.enabled).toBe(false);
    expect(result.enabled).toBe(false);
    expect(repository.rotateTokenIfDisabled).not.toHaveBeenCalled();
  });

  it('leaves enabled unchanged when a settings save omits it', async () => {
    repository.findShare.mockResolvedValue(share({ enabled: true }));
    repository.updateShare.mockImplementation(async (_org, _key, data) => share({
      ...data,
      enabled: false,
    }));

    const result = await service.saveShare('org-1', { scope: 'ALL', approvalsEnabled: false });

    expect(repository.updateShare.mock.calls[0][2]).not.toHaveProperty('enabled');
    expect(result.enabled).toBe(false);
  });

  it('returns the persisted token when a concurrent first save wins the create race', async () => {
    repository.findShare
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(share({ enabled: true, token: 'winner-token' }));
    repository.createShareIfAbsent.mockResolvedValue(null);
    repository.updateShare.mockResolvedValue(share({ enabled: true, token: 'winner-token' }));

    const result = await service.saveShare('org-1', { scope: 'ALL', enabled: true });

    expect(result.token).toBe('winner-token');
    expect(repository.updateShare.mock.calls[0][2]).not.toHaveProperty('token');
    expect(repository.rotateTokenIfDisabled).not.toHaveBeenCalled();
  });

  it('returns the winner token when a concurrent re-enable rotates first', async () => {
    repository.findShare
      .mockResolvedValueOnce(share({ enabled: false }))
      .mockResolvedValueOnce(share({ enabled: true, token: 'winner-token' }));
    repository.rotateTokenIfDisabled.mockResolvedValue(null);

    const result = await service.saveShare('org-1', { scope: 'ALL', enabled: true });

    expect(result.token).toBe('winner-token');
    expect(repository.updateShare).not.toHaveBeenCalled();
  });

  it.each([new Date(Date.now() - 1000).toISOString(), new Date(Date.now() + 366 * 86400000).toISOString()])(
    'rejects invalid expiry %s',
    async (expiresAt) => {
      await expect(service.saveShare('org-1', { scope: 'ALL', expiresAt })).rejects.toBeInstanceOf(BadRequestException);
      expect(repository.createShareIfAbsent).not.toHaveBeenCalled();
      expect(repository.rotateTokenIfDisabled).not.toHaveBeenCalled();
      expect(repository.updateShare).not.toHaveBeenCalled();
    },
  );

  it('validates campaign and brand ownership and rejects mismatched scope ids', async () => {
    await service.getShare('org-1', { scope: 'CAMPAIGN', campaignId: 'campaign-1' });
    expect(campaigns.get).toHaveBeenCalledWith('campaign-1', 'org-1');
    expect(repository.findShare).toHaveBeenCalledWith('org-1', 'campaign:campaign-1');

    await service.getShare('org-1', { scope: 'BRAND', brandId: 'brand-1' });
    expect(brands.getBrandOwnedStrict).toHaveBeenCalledWith('org-1', 'brand-1');
    expect(repository.findShare).toHaveBeenCalledWith('org-1', 'brand:brand-1');

    await expect(service.getShare('org-1', { scope: 'ALL', campaignId: 'campaign-1' })).rejects.toBeInstanceOf(BadRequestException);
    campaigns.get.mockResolvedValue(null);
    await expect(service.getShare('org-1', { scope: 'CAMPAIGN', campaignId: 'foreign' })).rejects.toBeInstanceOf(NotFoundException);
  });

  it('returns an explicitly whitelisted and sanitized public payload', async () => {
    repository.listPublicPosts.mockResolvedValue(publicPosts([post()]));
    const result = await service.getPublicCalendar(
      'secret-token',
      '2026-12-07T00:00:00.000Z',
      '2026-12-14T00:00:00.000Z',
    );

    expect(Object.keys(result).sort()).toEqual(['approvalsEnabled', 'expiresAt', 'posts', 'scope', 'title', 'truncated']);
    expect(result.truncated).toBe(false);
    expect(Object.keys(result.posts[0]).sort()).toEqual([
      'approvalStatus', 'clientApprovedAt', 'clientApprovedBy', 'clientChangeNote',
      'clientChangesRequestedAt', 'clientChangesRequestedBy', 'content', 'contentRevision',
      'media', 'paused', 'platform', 'publishDate', 'reference', 'reviewable', 'state',
      'thread', 'threadIncomplete',
    ]);
    expect(result.posts[0].content).toBe('<p>Hello <strong>client</strong></p>');
    expect(result.posts[0].media).toEqual([{ path: '/uploads/image.png', kind: 'image' }]);
    expect(result.posts[0].platform.picture).toBe('https://cdn.example.test/avatar.png');
    expect(result.posts[0].reference).not.toContain('post-1');
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain('secret-token');
    expect(serialized).not.toContain('must-not-leak');
    expect(serialized).not.toContain('access_token');
    expect(serialized).not.toContain('org-1');
    expect(serialized).not.toContain('campaign-1');
  });

  it('expands recurring occurrences into the requested public range in date order', async () => {
    repository.listPublicPosts.mockResolvedValue(publicPosts([
      post({
        publishDate: new Date('2026-12-01T12:00:00.000Z'),
        intervalInDays: 7,
      }),
      post({
        id: 'post-2',
        publishDate: new Date('2026-12-10T12:00:00.000Z'),
        intervalInDays: null,
      }),
    ]));

    const result = await service.getPublicCalendar(
      'secret-token',
      '2026-12-07T00:00:00.000Z',
      '2026-12-21T00:00:00.000Z',
    );

    expect(result.posts[0]).not.toHaveProperty('id');
    expect(result.posts.map((item) => item.publishDate.toISOString())).toEqual([
      '2026-12-08T12:00:00.000Z',
      '2026-12-10T12:00:00.000Z',
      '2026-12-15T12:00:00.000Z',
    ]);
    expect(result.posts.map((item) => item.reference)).toEqual([
      postReference(),
      referenceFor('post-2'),
      postReference(),
    ]);
    expect(JSON.stringify(result)).not.toContain('intervalInDays');
  });

  it('marks only future recurring occurrences as scheduled', async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-12-07T12:00:00.000Z'));
      repository.listPublicPosts.mockResolvedValue(publicPosts([
        post({
          publishDate: new Date('2026-12-01T12:00:00.000Z'),
          intervalInDays: 7,
          state: 'PUBLISHED',
          approvalStatus: null,
        }),
      ]));

      const result = await service.getPublicCalendar(
        'secret-token',
        '2026-12-01T00:00:00.000Z',
        '2026-12-21T00:00:00.000Z',
      );

      expect(result.posts.map((item) => item.state)).toEqual([
        'PUBLISHED',
        'QUEUE',
        'QUEUE',
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each(['post', 'organization'])('keeps future public repeats paused by the %s', async (pausedBy) => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-12-07T12:00:00.000Z'));
      repository.findActiveByToken.mockResolvedValue(share({
        organization: { pausedAt: pausedBy === 'organization' ? new Date() : null },
      }));
      repository.listPublicPosts.mockResolvedValue(publicPosts([
        post({
          publishDate: new Date('2026-12-01T12:00:00.000Z'),
          intervalInDays: 7,
          state: 'PUBLISHED',
          approvalStatus: null,
          pausedAt: pausedBy === 'post' ? new Date() : null,
        }),
      ]));

      const result = await service.getPublicCalendar(
        'secret-token',
        '2026-12-01T00:00:00.000Z',
        '2026-12-21T00:00:00.000Z',
      );

      expect(result.posts.map((item) => item.paused)).toEqual([false, true, true]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('treats campaign drafts without a stored approval status as reviewable', async () => {
    repository.listPublicPosts.mockResolvedValue(publicPosts([
      post({ approvalStatus: null, campaignId: 'campaign-1' }),
      post({ id: 'post-2', approvalStatus: null, campaignId: null }),
    ]));
    const result = await service.getPublicCalendar(
      'secret-token',
      '2026-12-07T00:00:00.000Z',
      '2026-12-14T00:00:00.000Z',
    );

    expect(result.posts[0]).toMatchObject({ approvalStatus: null, reviewable: true });
    expect(result.posts[1]).toMatchObject({ approvalStatus: null, reviewable: false });
  });

  it('fails closed for missing links and deleted campaign targets', async () => {
    repository.findActiveByToken.mockResolvedValue(null);
    await expect(service.getPublicCalendar('bad', '2026-12-07', '2026-12-08')).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.reviewPost('bad', 'reference', 'approve', 'Client')).rejects.toBeInstanceOf(NotFoundException);

    repository.findActiveByToken.mockResolvedValue(share({
      scope: 'CAMPAIGN', scopeKey: 'campaign:campaign-1', campaignId: 'campaign-1',
      campaign: { id: 'campaign-1', name: 'Launch', deletedAt: new Date() },
    }));
    await expect(service.getPublicCalendar('token', '2026-12-07', '2026-12-08')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('bounds and validates public date ranges before querying posts', async () => {
    await expect(service.getPublicCalendar('token', 'invalid', '2026-12-08')).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.getPublicCalendar('token', '2026-12-08', '2026-12-07')).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.getPublicCalendar('token', '2026-01-01', '2026-05-01')).rejects.toBeInstanceOf(BadRequestException);
    expect(repository.listPublicPosts).not.toHaveBeenCalled();
  });

  it('rejects review actions when approvals are disabled', async () => {
    repository.findActiveByToken.mockResolvedValue(share({ approvalsEnabled: false }));
    await expect(service.reviewPost('token', 'reference', 'approve', 'Client')).rejects.toBeInstanceOf(ForbiddenException);
    expect(repository.findPendingReviewPost).not.toHaveBeenCalled();
    expect(repository.transitionReview).not.toHaveBeenCalled();
  });

  it('approves a referenced pending draft without scheduling it', async () => {
    const result = await service.reviewPost('token', postReference(), 'approve', '  Client  ');
    expect(result.approvalStatus).toBe('approved');
    expect(result.clientApprovedBy).toBe('Client');
    const [target, postId, action, name, , now] = repository.transitionReview.mock.calls[0];
    expect(target.organizationId).toBe('org-1');
    expect(postId).toBe('post-1');
    expect(action).toBe('approve');
    expect(name).toBe('Client');
    expect(now).toBeInstanceOf(Date);
    expect(Object.keys(service)).not.toContain('changePostStatus');
    // M8: audit travels with the transition (same transaction in the repo).
    expect(audit.create).not.toHaveBeenCalled();
    expect(repository.transitionReview.mock.calls[0][7]).toEqual(expect.objectContaining({
      organizationId: 'org-1',
      action: 'campaign.draft.client_approve',
      entityId: 'campaign-1',
      details: JSON.stringify({ postId: 'post-1', contentRevision: 0, clientName: 'Client' }),
    }));
  });

  it('stores a trimmed request-changes name and note', async () => {
    const result = await service.reviewPost('token', postReference(), 'request-changes', 'Client', '  Revise the caption  ');
    expect(result).toMatchObject({
      approvalStatus: 'rejected',
      clientChangesRequestedBy: 'Client',
      clientChangeNote: 'Revise the caption',
    });
    expect(repository.transitionReview.mock.calls[0][4]).toBe('Revise the caption');
    expect(repository.transitionReview.mock.calls[0][7]).toEqual(expect.objectContaining({
      organizationId: 'org-1',
      action: 'campaign.draft.client_request_changes',
      entityId: 'campaign-1',
      details: JSON.stringify({ postId: 'post-1', contentRevision: 0, clientName: 'Client' }),
    }));
  });

  it('records the post campaign name in the audit entry for campaign-scoped shares', async () => {
    repository.findActiveByToken.mockResolvedValue(share({
      scope: 'CAMPAIGN',
      scopeKey: 'campaign:campaign-1',
      campaignId: 'campaign-1',
      campaign: { id: 'campaign-1', name: 'Share title', deletedAt: null },
    }));
    await service.reviewPost('token', postReference(), 'approve', 'Client');
    expect(repository.transitionReview.mock.calls[0][7]).toEqual(expect.objectContaining({
      entityId: 'campaign-1',
      entityName: 'Launch',
    }));
  });

  it('records the post campaign name in the audit entry for brand-scoped shares', async () => {
    repository.findActiveByToken.mockResolvedValue(share({
      scope: 'BRAND',
      scopeKey: 'brand:brand-1',
      brandId: 'brand-1',
      brand: { id: 'brand-1', name: 'Sunny' },
    }));
    await service.reviewPost('token', postReference(), 'request-changes', 'Client');
    expect(repository.transitionReview.mock.calls[0][7]).toEqual(expect.objectContaining({
      organizationId: 'org-1',
      action: 'campaign.draft.client_request_changes',
      entityId: 'campaign-1',
      entityName: 'Launch',
      details: JSON.stringify({ postId: 'post-1', contentRevision: 0, clientName: 'Client' }),
    }));
  });

  it('resolves a referenced post with one signed lookup, however many are pending (M11)', async () => {
    await service.reviewPost('token', referenceFor('post-1001'), 'approve', 'Client');
    expect(repository.findPendingReviewPost).toHaveBeenCalledTimes(1);
    expect(repository.findPendingReviewPost.mock.calls[0][1]).toBe('post-1001');
    expect(repository.transitionReview.mock.calls[0][1]).toBe('post-1001');
  });

  it('rejects a forged reference without any pending scan (M11)', async () => {
    await expect(
      service.reviewPost('token', referenceFor('post-1001').slice(0, -2) + 'xx', 'approve', 'Client'),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.reviewPost('token', 'garbage', 'approve', 'Client'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(repository.findPendingReviewPost).not.toHaveBeenCalled();
    expect(repository.transitionReview).not.toHaveBeenCalled();
  });

  it('does not write for an unknown reference or a lost concurrent transition', async () => {
    repository.findPendingReviewPost.mockResolvedValue(null);
    await expect(service.reviewPost('token', postReference(), 'approve', 'Client')).rejects.toBeInstanceOf(NotFoundException);
    expect(repository.transitionReview).not.toHaveBeenCalled();
    expect(audit.create).not.toHaveBeenCalled();

    repository.findPendingReviewPost.mockResolvedValue(
      { id: 'post-1', campaignId: 'campaign-1', contentRevision: 0, campaign: { name: 'Launch' } },
    );
    repository.transitionReview.mockResolvedValue({ count: 0 });
    await expect(service.reviewPost('token', postReference(), 'approve', 'Client')).rejects.toMatchObject({ status: 409 });
    expect(audit.create).not.toHaveBeenCalled();
  });

  it('validates reviewer names and note length before writing', async () => {
    await expect(service.reviewPost('token', 'reference', 'approve', ' ')).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.reviewPost('token', 'reference', 'approve', 'x'.repeat(81))).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.reviewPost('token', 'reference', 'request-changes', 'Client', 'x'.repeat(2001))).rejects.toBeInstanceOf(BadRequestException);
    expect(repository.transitionReview).not.toHaveBeenCalled();
  });

  it('caps expanded occurrences and flags truncation (audit A3)', async () => {
    // 20 daily recurring roots over a 92-day window expand to ~1,840
    // occurrences; the public payload must stop at the cap and say so.
    repository.listPublicPosts.mockResolvedValue(publicPosts(
      Array.from({ length: 20 }, (_, index) => post({
        id: `post-${index}`,
        group: `group-${index}`,
        publishDate: new Date('2026-12-01T12:00:00.000Z'),
        intervalInDays: 1,
        state: 'PUBLISHED',
        approvalStatus: null,
      })),
    ));
    const result = await service.getPublicCalendar(
      'secret-token',
      '2026-12-01T00:00:00.000Z',
      '2027-03-03T00:00:00.000Z',
    );
    expect(result.posts).toHaveLength(1000);
    expect(result.truncated).toBe(true);

    repository.listPublicPosts.mockResolvedValue(publicPosts([post()], true));
    const flagged = await service.getPublicCalendar(
      'secret-token',
      '2026-12-07T00:00:00.000Z',
      '2026-12-14T00:00:00.000Z',
    );
    expect(flagged.truncated).toBe(true);
    expect(flagged.posts).toHaveLength(1);
  });

  it('blocks external approval for a read-only org but keeps the calendar readable (F1-10)', async () => {
    process.env.ASAAS_API_KEY = 'test-key';
    process.env.ASAAS_WEBHOOK_TOKEN = 'test-webhook-token'; // Asaas needs complete config to enable billing (H6)
    try {
      const readOnly = new CalendarShareService(
        repository as any, campaigns as any, brands as any, audit as any,
        { getSubscriptionByOrganizationId: vi.fn().mockResolvedValue(null) } as any,
      );
      await expect(
        readOnly.reviewPost('token', postReference(), 'approve', 'Client')
      ).rejects.toMatchObject({ status: 402 });
      expect(repository.transitionReview).not.toHaveBeenCalled();
      await expect(
        readOnly.getPublicCalendar('token', '2026-12-07', '2026-12-08')
      ).resolves.toMatchObject({ posts: [] });
    } finally {
      delete process.env.ASAAS_API_KEY;
      delete process.env.ASAAS_WEBHOOK_TOKEN;
    }
  });
});
