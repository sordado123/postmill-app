import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'crypto';
import { CalendarShareRepository, type CalendarShareTarget } from './calendar-share.repository';

// The release page size. Kept literal so the regression still runs (and fails)
// against the unfixed repository, which does not export the constant.
const PAGE_SIZE = 1000;

const target = (scope: 'CAMPAIGN' | 'BRAND' | 'ALL'): CalendarShareTarget => ({
  organizationId: 'org-1',
  scope,
  scopeKey: scope === 'CAMPAIGN' ? 'campaign:campaign-1' : scope === 'BRAND' ? 'brand:brand-1' : 'all',
  campaignId: scope === 'CAMPAIGN' ? 'campaign-1' : null,
  brandId: scope === 'BRAND' ? 'brand-1' : null,
});

describe('CalendarShareRepository', () => {
  let calendarShare: Record<string, ReturnType<typeof vi.fn>>;
  let post: Record<string, ReturnType<typeof vi.fn>>;
  let repository: CalendarShareRepository;

  beforeEach(() => {
    calendarShare = {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
    };
    post = { findMany: vi.fn().mockResolvedValue([]), updateMany: vi.fn() };
    repository = new CalendarShareRepository({ model: { calendarShare, post } } as any);
  });

  it('resolves only enabled and unexpired tokens', async () => {
    calendarShare.findFirst.mockResolvedValue({ enabled: true, expiresAt: new Date(Date.now() + 1000) });
    await expect(repository.findActiveByToken('token', new Date())).resolves.toMatchObject({ enabled: true });
    // B3: lookup by SHA-256 hash, legacy plaintext as fallback.
    const tokenHash = createHash('sha256').update('token').digest('hex');
    expect(calendarShare.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { OR: [{ tokenHash }, { token: 'token' }] },
    }));

    calendarShare.findFirst.mockResolvedValue({ enabled: false, expiresAt: new Date(Date.now() + 1000) });
    await expect(repository.findActiveByToken('token', new Date())).resolves.toBeNull();
    calendarShare.findFirst.mockResolvedValue({ enabled: true, expiresAt: new Date(Date.now() - 1000) });
    await expect(repository.findActiveByToken('token', new Date())).resolves.toBeNull();
  });

  it.each(['CAMPAIGN', 'BRAND', 'ALL'] as const)('scopes public %s posts to the organization and allows channelless drafts', async (scope) => {
    post.findMany.mockResolvedValue([]);
    await repository.listPublicPosts(target(scope), new Date('2026-12-07'), new Date('2026-12-14'));
    const query = post.findMany.mock.calls[0][0];
    expect(query.where).toMatchObject({
      organizationId: 'org-1',
      deletedAt: null,
      parentPostId: null,
      OR: [
        { integrationId: null },
        { integration: { deletedAt: null, organizationId: 'org-1' } },
      ],
      ...(scope === 'CAMPAIGN' ? { campaignId: 'campaign-1' } : {}),
      ...(scope === 'BRAND' ? { brandId: 'brand-1' } : {}),
    });
    expect(query.take).toBe(PAGE_SIZE);
    expect(query.orderBy).toEqual({ id: 'asc' });
    expect(query.select.integration.select).not.toHaveProperty('token');
    expect(query.select.integration.select).not.toHaveProperty('refreshToken');
    expect(query.select).not.toHaveProperty('settings');
    expect(query.select).not.toHaveProperty('error');
  });

  it('selects recurring roots whose occurrences intersect the public range', async () => {
    post.findMany.mockResolvedValue([]);
    const startDate = new Date('2026-12-07T00:00:00.000Z');
    const endDate = new Date('2026-12-14T00:00:00.000Z');

    await repository.listPublicPosts(target('ALL'), startDate, endDate);

    const windowQuery = post.findMany.mock.calls[0][0];
    const recurringQuery = post.findMany.mock.calls[1][0];
    expect(windowQuery.where.publishDate).toEqual({ gte: startDate, lte: endDate });
    expect(windowQuery.where).not.toHaveProperty('intervalInDays');
    expect(recurringQuery.where.publishDate).toEqual({ not: null, lte: endDate });
    expect(recurringQuery.where.intervalInDays).toEqual({ gt: 0 });
    expect(recurringQuery.select.intervalInDays).toBe(true);
  });

  it('returns an in-window recurring root only once', async () => {
    post.findMany
      .mockResolvedValueOnce([{ id: 'recurring-root' }])
      .mockResolvedValueOnce([{ id: 'recurring-root' }]);

    const result = await repository.listPublicPosts(
      target('ALL'),
      new Date('2026-12-07T00:00:00.000Z'),
      new Date('2026-12-14T00:00:00.000Z'),
    );

    expect(result).toEqual({ posts: [{ id: 'recurring-root' }], truncated: false });
  });

  it('keeps recurring roots separate from the in-window result cap', async () => {
    // Window page is full (1,000) but the probe finds nothing beyond it, so
    // the result is complete and the recurring root is added on top.
    const windowPosts = Array.from({ length: 1000 }, (_, index) => ({ id: `window-${index}` }));
    post.findMany
      .mockResolvedValueOnce(windowPosts)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: 'recurring-root' }]);

    const result = await repository.listPublicPosts(
      target('ALL'),
      new Date('2026-12-07T00:00:00.000Z'),
      new Date('2026-12-14T00:00:00.000Z'),
    );

    expect(post.findMany).toHaveBeenCalledTimes(3);
    expect(post.findMany.mock.calls[0][0].take).toBe(1000);
    expect(post.findMany.mock.calls[0][0].where).not.toHaveProperty('intervalInDays');
    expect(post.findMany.mock.calls[1][0].take).toBe(1);
    expect(result.posts).toHaveLength(1001);
    expect(result.posts).toContainEqual({ id: 'recurring-root' });
    expect(result.truncated).toBe(false);
  });

  it('caps the window at 1,000 posts and flags truncation instead of paging unbounded (audit A3)', async () => {
    const start = new Date('2026-12-07T00:00:00.000Z');
    const end = new Date('2026-12-14T00:00:00.000Z');
    const page = (from: number, count: number) => Array.from({ length: count }, (_, index) => ({
      id: `post-${String(from + index).padStart(4, '0')}`,
      publishDate: new Date(start.getTime() + (from + index) * 1000),
    }));
    post.findMany
      .mockResolvedValueOnce(page(0, PAGE_SIZE))
      .mockResolvedValueOnce(page(PAGE_SIZE, 1));

    const result = await repository.listPublicPosts(target('ALL'), start, end);

    expect(result.posts).toHaveLength(PAGE_SIZE);
    expect(result.truncated).toBe(true);
    expect(post.findMany).toHaveBeenCalledTimes(3);
    expect(post.findMany.mock.calls[0][0].where.publishDate).toEqual({ gte: start, lte: end });
    expect(post.findMany.mock.calls[1][0].where.id).toEqual({ gt: 'post-0999' });
    expect(post.findMany.mock.calls[1][0].take).toBe(1);
    expect(post.findMany.mock.calls[1][0].where.publishDate).toEqual({ gte: start, lte: end });
  });

  it('restores publish-date order after paging by id', async () => {
    const start = new Date('2026-12-07T00:00:00.000Z');
    const end = new Date('2026-12-14T00:00:00.000Z');
    post.findMany
      .mockResolvedValueOnce(Array.from({ length: PAGE_SIZE }, (_, index) => ({
        id: `post-${String(index).padStart(4, '0')}`,
        publishDate: new Date(start.getTime() + (PAGE_SIZE - index) * 60000),
      })))
      .mockResolvedValueOnce([{ id: 'post-1000', publishDate: start }]);

    const result = await repository.listPublicPosts(target('ALL'), start, end);

    expect(result.truncated).toBe(true);
    expect(result.posts[0].id).toBe('post-0999');
    const times = result.posts.map((post) => post.publishDate?.getTime() ?? 0);
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  it('caps recurring roots and flags truncation (audit A3)', async () => {
    const recurring = Array.from({ length: 251 }, (_, index) => ({
      id: `recurring-${index}`,
      publishDate: new Date('2026-12-01T00:00:00.000Z'),
    }));
    post.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(recurring);

    const result = await repository.listPublicPosts(
      target('ALL'),
      new Date('2026-12-07T00:00:00.000Z'),
      new Date('2026-12-14T00:00:00.000Z'),
    );

    expect(post.findMany.mock.calls[1][0].take).toBe(251);
    expect(result.posts).toHaveLength(250);
    expect(result.truncated).toBe(true);
  });

  it('limits review candidates to pending or unset campaign drafts', async () => {
    post.findMany.mockResolvedValue([]);
    await repository.listPendingReviewPosts(target('ALL'));
    expect(post.findMany.mock.calls[0][0].where).toMatchObject({
      organizationId: 'org-1',
      campaignId: { not: null },
      state: 'DRAFT',
      deletedAt: null,
      AND: [{ OR: [{ approvalStatus: 'pending' }, { approvalStatus: null }] }],
      OR: [
        { integrationId: null },
        { integration: { deletedAt: null, organizationId: 'org-1' } },
      ],
    });
    expect(post.findMany.mock.calls[0][0].where).not.toHaveProperty('approvalStatus');
    expect(post.findMany.mock.calls[0][0].select).toMatchObject({
      id: true,
      campaignId: true,
      campaign: { select: { name: true } },
    });
  });

  it('keyset-paginates review candidates after the supplied ID', async () => {
    post.findMany.mockResolvedValue([]);

    await repository.listPendingReviewPosts(target('ALL'), 'post-1000');

    const query = post.findMany.mock.calls[0][0];
    expect(query.where.id).toEqual({ gt: 'post-1000' });
    expect(query.orderBy).toEqual({ id: 'asc' });
    expect(query.take).toBe(1000);
  });

  it('atomically approves only a pending or unset draft and records the client', async () => {
    const now = new Date();
    post.updateMany.mockResolvedValue({ count: 1 });
    await repository.transitionReview(target('CAMPAIGN'), 'post-1', 'approve', 'Client', null, now);
    const query = post.updateMany.mock.calls[0][0];
    expect(query.where).toMatchObject({
      id: 'post-1', organizationId: 'org-1', campaignId: 'campaign-1', state: 'DRAFT',
      AND: [{ OR: [{ approvalStatus: 'pending' }, { approvalStatus: null }] }],
      OR: [
        { integrationId: null },
        { integration: { deletedAt: null, organizationId: 'org-1' } },
      ],
    });
    expect(query.where).not.toHaveProperty('approvalStatus');
    expect(query.data).toMatchObject({
      approvalStatus: 'approved', approvedById: null, approvedAt: null,
      clientApprovedBy: 'Client', clientApprovedAt: now, clientChangesRequestedBy: null,
    });
  });

  it('atomically records request changes without an internal approver', async () => {
    const now = new Date();
    post.updateMany.mockResolvedValue({ count: 1 });
    await repository.transitionReview(target('ALL'), 'post-1', 'request-changes', 'Client', 'Revise', now);
    const query = post.updateMany.mock.calls[0][0];
    expect(query.where).toMatchObject({
      OR: [
        { integrationId: null },
        { integration: { deletedAt: null, organizationId: 'org-1' } },
      ],
    });
    expect(query.data).toMatchObject({
      approvalStatus: 'rejected', approvedById: null, approvedAt: null,
      clientChangesRequestedBy: 'Client', clientChangesRequestedAt: now,
      clientChangeNote: 'Revise', clientApprovedBy: null, clientApprovedAt: null,
    });
  });

  it('creates the first link and reuses the winner on a unique race', async () => {
    const data = { token: 'token', enabled: true, approvalsEnabled: true, expiresAt: new Date() };
    calendarShare.create.mockResolvedValue({ id: 'share-1' });
    await expect(repository.createShareIfAbsent(target('BRAND'), data)).resolves.toEqual({ id: 'share-1' });
    expect(calendarShare.create).toHaveBeenCalledWith({
      data: { ...target('BRAND'), ...data },
      include: expect.anything(),
    });

    calendarShare.create.mockRejectedValue({ code: 'P2002' });
    await expect(repository.createShareIfAbsent(target('BRAND'), data)).resolves.toBeNull();

    calendarShare.create.mockRejectedValue({ code: 'P2025' });
    await expect(repository.createShareIfAbsent(target('BRAND'), data)).rejects.toEqual({ code: 'P2025' });
  });

  it('rotates only a disabled link and updates settings in place otherwise', async () => {
    const data = { token: 'new-token', enabled: true, approvalsEnabled: true, expiresAt: new Date() };
    calendarShare.findUnique.mockResolvedValue({ token: 'persisted-token' });

    calendarShare.updateMany.mockResolvedValue({ count: 0 });
    await expect(repository.rotateTokenIfDisabled('org-1', 'brand:brand-1', data)).resolves.toBeNull();

    calendarShare.updateMany.mockResolvedValue({ count: 1 });
    await expect(repository.rotateTokenIfDisabled('org-1', 'brand:brand-1', data)).resolves.toEqual({
      token: 'persisted-token',
    });
    expect(calendarShare.updateMany).toHaveBeenLastCalledWith({
      where: { organizationId: 'org-1', scopeKey: 'brand:brand-1', enabled: false },
      data,
    });

    const settings = { enabled: true, approvalsEnabled: true, expiresAt: data.expiresAt };
    await repository.updateShare('org-1', 'brand:brand-1', settings);
    expect(calendarShare.updateMany).toHaveBeenLastCalledWith({
      where: { organizationId: 'org-1', scopeKey: 'brand:brand-1' },
      data: settings,
    });
  });

  it('disables through org scope', async () => {
    calendarShare.findUnique.mockResolvedValue({});
    await repository.disableShare('org-1', 'brand:brand-1');
    expect(calendarShare.updateMany).toHaveBeenCalledWith({
      where: { organizationId: 'org-1', scopeKey: 'brand:brand-1' },
      data: { enabled: false },
    });
  });
});
