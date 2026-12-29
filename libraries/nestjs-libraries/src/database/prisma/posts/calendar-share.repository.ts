import { Injectable } from '@nestjs/common';
import { createHash } from 'crypto';
import type { CalendarShareScope, Prisma } from '@prisma/client';
import { PrismaRepository } from '@postmill-ai/nestjs-libraries/database/prisma/prisma.service';

export interface CalendarShareTarget {
  token?: string;
  organizationId: string;
  scope: CalendarShareScope;
  scopeKey: string;
  campaignId: string | null;
  brandId: string | null;
}

export const PENDING_REVIEW_PAGE_SIZE = 1000;

export interface CalendarShareSettings {
  enabled: boolean;
  approvalsEnabled: boolean;
  expiresAt: Date;
}

export interface CalendarShareUpdateData {
  enabled?: boolean;
  approvalsEnabled: boolean;
  expiresAt: Date;
  // B3: token rotation while the link stays enabled.
  token?: string;
  tokenHash?: string;
}

export interface CalendarShareWriteData extends CalendarShareSettings {
  tokenHash?: string;
  token: string;
}
export const PUBLIC_POST_PAGE_SIZE = 1000;

/**
 * Audit 2026-12-28 (channels A3): the public calendar is an unauthenticated
 * endpoint throttled only by IP, so its payload needs a hard ceiling. At
 * most this many in-window roots plus this many recurring roots are loaded;
 * anything beyond is reported via `truncated` instead of silently paging
 * the whole 92-day window into memory and the response.
 */
export const MAX_PUBLIC_POSTS = 1000;
export const MAX_PUBLIC_RECURRING_POSTS = 250;

const shareInclude = {
  campaign: { select: { id: true, name: true, deletedAt: true } },
  brand: { select: { id: true, name: true, enabled: true } },
  organization: { select: { pausedAt: true } },
} satisfies Prisma.CalendarShareInclude;

const postSelect = {
  id: true,
  contentRevision: true,
  group: true,
  campaignId: true,
  brandId: true,
  integrationId: true,
  content: true,
  image: true,
  publishDate: true,
  intervalInDays: true,
  state: true,
  approvalStatus: true,
  pausedAt: true,
  clientApprovedBy: true,
  clientApprovedAt: true,
  clientChangesRequestedBy: true,
  clientChangesRequestedAt: true,
  clientChangeNote: true,
  integration: {
    select: {
      providerIdentifier: true,
      name: true,
      picture: true,
    },
  },
} satisfies Prisma.PostSelect;

@Injectable()
export class CalendarShareRepository {
  constructor(
    private readonly _prisma: PrismaRepository<'calendarShare' | 'post'>,
  ) {}

  findShare(organizationId: string, scopeKey: string) {
    return this._prisma.model.calendarShare.findUnique({
      where: { organizationId_scopeKey: { organizationId, scopeKey } },
      include: shareInclude,
    });
  }

  findActiveByToken(token: string, now: Date) {
    // B3: new rows store only a SHA-256 lookup hash (plus the token
    // AES-GCM-encrypted for re-display); legacy plaintext rows still
    // resolve by the token column until they are rotated/re-saved.
    const tokenHash = createHash('sha256').update(token).digest('hex');
    return this._prisma.model.calendarShare.findFirst({
      where: { OR: [{ tokenHash }, { token }] },
      include: shareInclude,
    }).then((share) => share?.enabled && share.expiresAt > now ? share : null);
  }

  /**
   * Insert the first link for a derived scope. Returns `null` when another
   * request won the unique `(organizationId, scopeKey)` race, so callers can
   * reuse the persisted winner instead of replacing its token.
   */
  async createShareIfAbsent(
    target: CalendarShareTarget,
    data: CalendarShareWriteData,
  ) {
    try {
      return await this._prisma.model.calendarShare.create({
        data: { ...target, ...data },
        include: shareInclude,
      });
    } catch (error) {
      if ((error as { code?: string })?.code === 'P2002') return null;
      throw error;
    }
  }

  async updateShare(
    organizationId: string,
    scopeKey: string,
    data: CalendarShareUpdateData,
  ) {
    await this._prisma.model.calendarShare.updateMany({
      where: { organizationId, scopeKey },
      data,
    });
    return this.findShare(organizationId, scopeKey);
  }

  /**
   * Rotate the token only while the link is disabled. The conditional write
   * lets concurrent re-enables converge on a single token: one request rotates,
   * the others see no row to update and read back the winner's token.
   */
  async rotateTokenIfDisabled(
    organizationId: string,
    scopeKey: string,
    data: CalendarShareWriteData,
  ) {
    const { count } = await this._prisma.model.calendarShare.updateMany({
      where: { organizationId, scopeKey, enabled: false },
      data,
    });
    return count ? this.findShare(organizationId, scopeKey) : null;
  }

  async disableShare(organizationId: string, scopeKey: string) {
    await this._prisma.model.calendarShare.updateMany({
      where: { organizationId, scopeKey },
      data: { enabled: false },
    });
    return this.findShare(organizationId, scopeKey);
  }

  private _postScope(target: CalendarShareTarget): Prisma.PostWhereInput {
    return {
      organizationId: target.organizationId,
      deletedAt: null,
      parentPostId: null,
      OR: [
        { integrationId: null },
        { integration: { deletedAt: null, organizationId: target.organizationId } },
      ],
      ...(target.scope === 'CAMPAIGN' ? { campaignId: target.campaignId! } : {}),
      ...(target.scope === 'BRAND' ? { brandId: target.brandId! } : {}),
    };
  }

  private _publicPostsPage(
    target: CalendarShareTarget,
    startDate: Date,
    endDate: Date,
    cursor?: string,
    take: number = PUBLIC_POST_PAGE_SIZE,
  ) {
    return this._prisma.model.post.findMany({
      where: {
        ...this._postScope(target),
        publishDate: { gte: startDate, lte: endDate },
        ...(cursor ? { id: { gt: cursor } } : {}),
      },
      select: postSelect,
      // Page by the primary key: ids are unique, so every matching row is
      // visited exactly once regardless of how its publish date sorts. The
      // publish-date order is restored on the complete result below.
      orderBy: { id: 'asc' },
      take,
    });
  }

  /**
   * Posts in the share's window, capped (audit A3): up to MAX_PUBLIC_POSTS
   * in-window roots and MAX_PUBLIC_RECURRING_POSTS recurring roots. One extra
   * row is probed past each cap so overflow is reported as `truncated`
   * instead of silently dropping posts or returning an unbounded payload
   * from this unauthenticated endpoint.
   */
  async listPublicPosts(target: CalendarShareTarget, startDate: Date, endDate: Date) {
    const posts = await this._publicPostsPage(target, startDate, endDate);
    let truncated = false;
    if (posts.length >= MAX_PUBLIC_POSTS) {
      const probe = await this._publicPostsPage(
        target,
        startDate,
        endDate,
        posts[posts.length - 1].id,
        1,
      );
      truncated = probe.length > 0;
    }
    const recurringPosts = await this._prisma.model.post.findMany({
      where: {
        ...this._postScope(target),
        publishDate: { not: null, lte: endDate },
        intervalInDays: { gt: 0 },
      },
      select: postSelect,
      orderBy: [{ publishDate: 'asc' }, { id: 'asc' }],
      take: MAX_PUBLIC_RECURRING_POSTS + 1,
    });
    if (recurringPosts.length > MAX_PUBLIC_RECURRING_POSTS) {
      truncated = true;
      recurringPosts.length = MAX_PUBLIC_RECURRING_POSTS;
    }
    const postIds = new Set(posts.map((post) => post.id));
    return {
      posts: posts
        .concat(recurringPosts.filter((post) => !postIds.has(post.id)))
        .sort((a, b) =>
          (a.publishDate?.getTime() ?? 0) - (b.publishDate?.getTime() ?? 0) ||
          (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
        ),
      truncated,
    };
  }

  publicThreadItems(target: CalendarShareTarget, groups: string[]) {
    // M10: children are scoped like roots (campaign/brand when the share is,
    // integration inside the org) — a coinciding `group` in another
    // brand/campaign of the same org must not leak its replies into this
    // link. Legacy children with null campaign/brand stay visible; the
    // service additionally filters each reply against its root.
    return this._prisma.model.post.findMany({ where: { organizationId: target.organizationId, group: { in: [...new Set(groups)] }, deletedAt: null, parentPostId: { not: null },
        OR: [{ integrationId: null }, { integration: { deletedAt: null, organizationId: target.organizationId } }],
        ...(target.scope === 'CAMPAIGN' ? { AND: [{ OR: [{ campaignId: target.campaignId! }, { campaignId: null }] }] } : {}),
        ...(target.scope === 'BRAND' ? { AND: [{ OR: [{ brandId: target.brandId! }, { brandId: null }] }] } : {}) },
      select: { id: true, group: true, parentPostId: true, campaignId: true, brandId: true, integrationId: true, content: true, image: true, contentRevision: true, delay: true }, take: 5001 });
  }

  // M11: resolve a signed reference by id instead of scanning every pending
  // draft. Same scope/pending predicates as listPendingReviewPosts.
  findPendingReviewPost(target: CalendarShareTarget, id: string, revision: number) {
    return this._prisma.model.post.findFirst({
      where: {
        ...this._postScope(target),
        id, contentRevision: revision,
        campaignId: target.scope === 'CAMPAIGN' ? target.campaignId! : { not: null },
        state: 'DRAFT',
        AND: [{ OR: [{ approvalStatus: 'pending' }, { approvalStatus: null }] }],
      },
      select: { id: true, contentRevision: true, campaignId: true, campaign: { select: { name: true } } },
    });
  }

  listPendingReviewPosts(target: CalendarShareTarget, cursor?: string) {
    return this._prisma.model.post.findMany({
      where: {
        ...this._postScope(target),
        ...(cursor ? { id: { gt: cursor } } : {}),
        campaignId: target.scope === 'CAMPAIGN' ? target.campaignId! : { not: null },
        state: 'DRAFT',
        // Campaign drafts created before the approval flow (or tagged into a
        // campaign later) have no stored status and are treated as pending.
        AND: [{ OR: [{ approvalStatus: 'pending' }, { approvalStatus: null }] }],
      },
      select: { id: true, contentRevision: true, campaignId: true, campaign: { select: { name: true } } },
      orderBy: { id: 'asc' },
      take: PENDING_REVIEW_PAGE_SIZE,
    });
  }

  async transitionReview(
    target: CalendarShareTarget,
    postId: string,
    action: 'approve' | 'request-changes',
    reviewerName: string,
    note: string | null,
    now: Date,
    expectedRevision: number,
    audit?: { organizationId: string; action: string; entityId: string; entityName?: string; details: string },
  ) {
    const approved = action === 'approve';
    const write = (client: any) => client.post.updateMany({
      where: {
        ...this._postScope(target),
        id: postId,
        contentRevision: expectedRevision,
        ...(target.token ? { organization: { calendarShares: { some: { OR: [{ tokenHash: createHash('sha256').update(target.token).digest('hex') }, { token: target.token }], enabled: true, approvalsEnabled: true, expiresAt: { gt: now } } } } } : {}),
        campaignId: target.scope === 'CAMPAIGN' ? target.campaignId! : { not: null },
        state: 'DRAFT',
        AND: [{ OR: [{ approvalStatus: 'pending' }, { approvalStatus: null }] }],
      },
      data: approved
        ? {
            approvalStatus: 'approved',
            approvedById: null,
            approvedAt: null,
            clientApprovedBy: reviewerName,
            clientApprovedAt: now,
            clientChangesRequestedBy: null,
            clientChangesRequestedAt: null,
            clientChangeNote: null,
          }
        : {
            approvalStatus: 'rejected',
            approvedById: null,
            approvedAt: null,
            clientApprovedBy: null,
            clientApprovedAt: null,
            clientChangesRequestedBy: reviewerName,
            clientChangesRequestedAt: now,
            clientChangeNote: note,
          },
    });
    // M8: transition + audit commit together; without an audit payload the
    // plain conditional write is kept (existing callers/tests).
    if (!audit) return write(this._prisma.model);
    const client = this._prisma.model as any;
    return client.$transaction(async (tx: any) => {
      const result = await write(tx);
      if (result.count) {
        await tx.auditLog.create({ data: { organizationId: audit.organizationId, action: audit.action, entity: 'campaign', entityId: audit.entityId, entityName: audit.entityName, details: audit.details } });
      }
      return result;
    });
  }
}
