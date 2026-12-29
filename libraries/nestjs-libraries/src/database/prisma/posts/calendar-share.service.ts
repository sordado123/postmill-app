import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { AuthService } from '@postmill-ai/helpers/auth/auth.service';
import type { CalendarShareScope, State } from '@prisma/client';
import { sanitizePostContent } from '@postmill-ai/helpers/utils/sanitize.post.content';
import { isVideoPath } from '@postmill-ai/helpers/utils/video.extensions';
import { CampaignsService } from '@postmill-ai/nestjs-libraries/database/prisma/campaigns/campaigns.service';
import { BrandsService } from '@postmill-ai/nestjs-libraries/brands/brands.service';
import { AuditService } from '@postmill-ai/nestjs-libraries/database/prisma/audit/audit.service';
import {
  CalendarShareRepository,
  type CalendarShareTarget,
} from './calendar-share.repository';
import { SubscriptionRepository } from '@postmill-ai/nestjs-libraries/database/prisma/subscriptions/subscription.repository';
import {
  orgIsReadOnly,
  READ_ONLY_MESSAGE_PT_BR,
} from '@postmill-ai/nestjs-libraries/database/prisma/subscriptions/read-only';

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;
const MAX_EXPIRY_MS = 365 * DAY_MS;
const MAX_RANGE_MS = 92 * DAY_MS;
/**
 * Audit 2026-12-28 (channels A3): recurring roots expand up to 92 occurrences
 * each in the public window, so the expanded payload is capped too; overflow
 * is surfaced as `truncated` on the response.
 */
export const MAX_PUBLIC_OCCURRENCES = 1000;

export interface CalendarShareInput {
  scope: CalendarShareScope;
  campaignId?: string;
  brandId?: string;
}

export interface SaveCalendarShareInput extends CalendarShareInput {
  enabled?: boolean;
  approvalsEnabled?: boolean;
  expiresAt?: string;
  // B3: mint a fresh link without disabling first (old link dies at once).
  rotateToken?: boolean;
}

interface ShareRecord extends CalendarShareTarget {
  id: string;
  token: string;
  enabled: boolean;
  approvalsEnabled: boolean;
  expiresAt: Date;
  campaign: { id: string; name: string; deletedAt: Date | null } | null;
  brand: { id: string; name: string | null; enabled?: boolean } | null;
  organization: { pausedAt: Date | null };
}

interface PostRecord {
  group: string;
  contentRevision: number;
  id: string;
  campaignId: string | null;
  brandId: string | null;
  integrationId: string | null;
  content: string;
  image: string | null;
  publishDate: Date;
  intervalInDays: number | null;
  state: State;
  approvalStatus: string | null;
  pausedAt: Date | null;
  clientApprovedBy: string | null;
  clientApprovedAt: Date | null;
  clientChangesRequestedBy: string | null;
  clientChangesRequestedAt: Date | null;
  clientChangeNote: string | null;
  integration: {
    providerIdentifier: string;
    name: string;
    picture: string | null;
  } | null;
}

@Injectable()
export class CalendarShareService {
  constructor(
    private readonly _repository: CalendarShareRepository,
    private readonly _campaigns: CampaignsService,
    private readonly _brands: BrandsService,
    private readonly _audit: AuditService,
    // layering: sanctioned leaf-read — F1-10 read-only check for external
    // approval (token route has no org session for the HTTP guard).
    @Optional() private readonly _subscriptions?: SubscriptionRepository,
  ) {}

  private async _target(
    organizationId: string,
    input: CalendarShareInput,
  ): Promise<CalendarShareTarget> {
    if (input.scope === 'CAMPAIGN') {
      if (!input.campaignId || input.brandId) {
        throw new BadRequestException('Um link de campanha exige somente o campaignId.');
      }
      const campaign = await this._campaigns.get(input.campaignId, organizationId);
      if (!campaign) throw new NotFoundException('Campanha não encontrada.');
      return {
        organizationId,
        scope: input.scope,
        scopeKey: `campaign:${input.campaignId}`,
        campaignId: input.campaignId,
        brandId: null,
      };
    }
    if (input.scope === 'BRAND') {
      if (!input.brandId || input.campaignId) {
        throw new BadRequestException('Um link de marca exige somente o brandId.');
      }
      await this._brands.getBrandOwnedStrict(organizationId, input.brandId);
      return {
        organizationId,
        scope: input.scope,
        scopeKey: `brand:${input.brandId}`,
        campaignId: null,
        brandId: input.brandId,
      };
    }
    if (input.scope === 'ALL') {
      if (input.campaignId || input.brandId) {
        throw new BadRequestException('Um link de todas as publicações não aceita campaignId nem brandId.');
      }
      return {
        organizationId,
        scope: input.scope,
        scopeKey: 'all',
        campaignId: null,
        brandId: null,
      };
    }
    throw new BadRequestException('Escopo de compartilhamento inválido.');
  }

  private _expiry(value: string | undefined, fallback?: Date): Date {
    const candidate = value === undefined
      ? fallback ?? new Date(Date.now() + WEEK_MS)
      : new Date(value);
    const now = Date.now();
    if (!Number.isFinite(candidate.getTime()) || candidate.getTime() <= now) {
      throw new BadRequestException('A data de expiração deve estar no futuro.');
    }
    if (candidate.getTime() > now + MAX_EXPIRY_MS) {
      throw new BadRequestException('A expiração não pode passar de um ano.');
    }
    return candidate;
  }

  // B3: the DB never holds a usable plaintext link for new/rotated rows:
  // `token` is AES-GCM encrypted (so the owner can re-display the link)
  // and `tokenHash` is the SHA-256 lookup key. Legacy plaintext rows are
  // read as-is and upgraded on the next save/rotation.
  private _storedToken(plain: string) {
    return {
      token: AuthService.fixedEncryption(plain),
      tokenHash: createHash('sha256').update(plain).digest('hex'),
    };
  }

  private _plainToken(stored: string): string {
    return stored.startsWith('v2:') ? AuthService.fixedDecryption(stored) : stored;
  }

  private _managementShare(share: ShareRecord) {
    return {
      token: this._plainToken(share.token),
      scope: share.scope,
      campaignId: share.campaignId,
      brandId: share.brandId,
      enabled: share.enabled,
      approvalsEnabled: share.approvalsEnabled,
      expiresAt: share.expiresAt,
    };
  }

  async getShare(organizationId: string, input: CalendarShareInput) {
    const target = await this._target(organizationId, input);
    const share = await this._repository.findShare(organizationId, target.scopeKey);
    return share ? this._managementShare(share as ShareRecord) : null;
  }

  async saveShare(organizationId: string, input: SaveCalendarShareInput) {
    const target = await this._target(organizationId, input);
    const existing = await this._repository.findShare(
      organizationId,
      target.scopeKey,
    ) as ShareRecord | null;
    const enabled = input.enabled ?? existing?.enabled ?? true;
    const approvalsEnabled = input.approvalsEnabled ?? existing?.approvalsEnabled ?? false;
    // B4: turning a link off never needs a future expiry — an already
    // expired link must still be disableable via PUT, not only DELETE.
    const expiresAt = input.enabled === false && input.expiresAt === undefined && existing
      ? existing.expiresAt
      : this._expiry(input.expiresAt, existing?.expiresAt);
    // A settings save writes `enabled` only to disable. The update below runs
    // only while the row read was enabled (re-enabling rotates through
    // rotateTokenIfDisabled), so writing `true` could only resurrect a link a
    // concurrent request just disabled, on its old token.
    const settings = {
      approvalsEnabled,
      expiresAt,
      ...(input.enabled === false ? { enabled: false } : {}),
      // B3: explicit rotation while enabled, or opportunistic upgrade of a
      // legacy plaintext row on any settings save.
      ...(existing && enabled && input.rotateToken
        ? this._storedToken(randomBytes(32).toString('hex'))
        : existing && !existing.token.startsWith('v2:')
          ? this._storedToken(existing.token)
          : {}),
    };

    // First save: create once. A concurrent request may win the unique
    // (organizationId, scopeKey) race; we then reuse its row instead of
    // replacing the token its successful response already returned.
    if (!existing) {
      const created = await this._repository.createShareIfAbsent(target, {
        ...this._storedToken(randomBytes(32).toString('hex')),
        enabled,
        approvalsEnabled,
        expiresAt,
      });
      if (created) return this._managementShare(created as ShareRecord);
    }

    const current = existing ?? await this._repository.findShare(
      organizationId,
      target.scopeKey,
    ) as ShareRecord | null;
    if (!current) throw new NotFoundException('Link de compartilhamento não encontrado.');

    // Re-enable rotates the token exactly once. If a concurrent re-enable wins
    // the conditional write, fall through and return the token it persisted so
    // both successful responses contain a link that resolves.
    if (!current.enabled && enabled) {
      const rotated = await this._repository.rotateTokenIfDisabled(
        organizationId,
        target.scopeKey,
        {
          ...this._storedToken(randomBytes(32).toString('hex')),
          enabled: true,
          approvalsEnabled,
          expiresAt,
        },
      );
      if (rotated) return this._managementShare(rotated as ShareRecord);
    } else {
      const updated = await this._repository.updateShare(
        organizationId,
        target.scopeKey,
        settings,
      );
      if (updated) return this._managementShare(updated as ShareRecord);
    }

    const persisted = await this._repository.findShare(
      organizationId,
      target.scopeKey,
    ) as ShareRecord | null;
    if (!persisted) throw new NotFoundException('Link de compartilhamento não encontrado.');
    return this._managementShare(persisted);
  }

  async disableShare(organizationId: string, input: CalendarShareInput) {
    const target = await this._target(organizationId, input);
    const share = await this._repository.disableShare(organizationId, target.scopeKey);
    return share ? this._managementShare(share as ShareRecord) : null;
  }

  private async _activeShare(token: string): Promise<ShareRecord> {
    const share = await this._repository.findActiveByToken(token, new Date()) as ShareRecord | null;
    if (
      !share ||
      (share.scope === 'CAMPAIGN' && (!share.campaign || share.campaign.deletedAt)) ||
      // B4: a disabled brand's link stops resolving, like a deleted campaign.
      (share.scope === 'BRAND' && (!share.brand || share.brand.enabled === false))
    ) {
      throw new NotFoundException('Calendário indisponível ou expirado.');
    }
    try {
      return { ...share, token: this._plainToken(share.token) };
    } catch {
      throw new NotFoundException('Calendário indisponível ou expirado.');
    }
  }

  private _range(startDate: string, endDate: string) {
    const start = new Date(startDate);
    const end = new Date(endDate);
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || start > end) {
      throw new BadRequestException('Período do calendário inválido.');
    }
    if (end.getTime() - start.getTime() > MAX_RANGE_MS) {
      throw new BadRequestException('O período do calendário não pode passar de 92 dias.');
    }
    return { start, end };
  }

  // M11: the reference embeds the post id + revision (base64url, so the raw
  // id never appears) signed with the share token. Resolving it is one
  // indexed lookup; a forged/garbage reference is rejected without scanning
  // every pending draft. References are minted fresh on each calendar load,
  // so no legacy-format fallback is kept.
  private _reference(token: string, postId: string, revision: number): string {
    const signature = createHmac('sha256', token).update(postId + ":" + revision).digest('base64url');
    return Buffer.from(postId).toString('base64url') + '.' + revision + '.' + signature;
  }

  private _parseReference(token: string, reference: string): { postId: string; revision: number } | null {
    const parts = reference.split('.');
    if (parts.length !== 3) return null;
    let postId: string;
    try { postId = Buffer.from(parts[0], 'base64url').toString('utf8'); } catch { return null; }
    const revision = Number(parts[1]);
    if (!postId || postId.length > 100 || !Number.isInteger(revision) || revision < 0) return null;
    const expected = Buffer.from(createHmac('sha256', token).update(postId + ":" + revision).digest('base64url'));
    const actual = Buffer.from(parts[2]);
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
    return { postId, revision };
  }

  private _assetPath(value: string | null): string | null {
    if (!value) return null;
    const path = value.split(/[?#]/, 1)[0].trim();
    return path && !/[\u0000-\u001f]/.test(path) ? path : null;
  }

  private _media(image: string | null) {
    if (!image) return [];
    try {
      const parsed: unknown = JSON.parse(image);
      if (!Array.isArray(parsed)) return [];
      return parsed.flatMap((item) => {
        const path = this._assetPath(typeof item?.path === 'string' ? item.path : null);
        return path ? [{ path, kind: isVideoPath(path) ? 'video' as const : 'image' as const }] : [];
      });
    } catch {
      return [];
    }
  }

  private _publicPost(share: ShareRecord, post: PostRecord) {
    const state =
      post.state === 'PUBLISHED' &&
      !!post.intervalInDays &&
      post.intervalInDays > 0 &&
      post.publishDate.getTime() > Date.now()
        ? 'QUEUE'
        : post.state;
    // Campaign drafts created before the approval flow (or tagged into a
    // campaign later) have no stored status and are treated as pending.
    const pendingApproval =
      !post.approvalStatus || post.approvalStatus === 'pending';
    return {
      reference: this._reference(share.token, post.id, post.contentRevision),
      contentRevision: post.contentRevision,
      content: sanitizePostContent(post.content),
      media: this._media(post.image),
      platform: post.integration ? {
        identifier: post.integration.providerIdentifier,
        name: post.integration.name,
        picture: this._assetPath(post.integration.picture),
      } : null,
      publishDate: post.publishDate,
      state,
      approvalStatus: post.approvalStatus,
      paused: state === 'QUEUE' && !!(post.pausedAt || share.organization.pausedAt),
      reviewable: post.state === 'DRAFT' && pendingApproval && !!post.campaignId,
      clientApprovedBy: post.clientApprovedBy,
      clientApprovedAt: post.clientApprovedAt,
      clientChangesRequestedBy: post.clientChangesRequestedBy,
      clientChangesRequestedAt: post.clientChangesRequestedAt,
      clientChangeNote: post.clientChangeNote,
    };
  }

  private _occurrencesInRange(posts: PostRecord[], start: Date, end: Date) {
    return posts.flatMap((post) => {
      if (!post.intervalInDays || post.intervalInDays <= 0) {
        return [post];
      }

      const intervalMs = post.intervalInDays * DAY_MS;
      const baseTime = post.publishDate.getTime();
      const firstIndex = Math.max(
        0,
        Math.ceil((start.getTime() - baseTime) / intervalMs),
      );
      const occurrences = [];
      for (let index = firstIndex; ; index++) {
        const occurrenceTime = baseTime + index * intervalMs;
        if (occurrenceTime > end.getTime()) break;
        occurrences.push({ ...post, publishDate: new Date(occurrenceTime) });
      }
      return occurrences;
    }).sort((a, b) =>
      a.publishDate.getTime() - b.publishDate.getTime() || a.id.localeCompare(b.id)
    );
  }

  async getPublicCalendar(token: string, startDate: string, endDate: string) {
    const share = await this._activeShare(token);
    const { start, end } = this._range(startDate, endDate);
    const { posts, truncated: postsTruncated } =
      await this._repository.listPublicPosts(share, start, end);
    const expanded = this._occurrencesInRange(
      posts as unknown as PostRecord[],
      start,
      end,
    );
    const occurrences = expanded.slice(0, MAX_PUBLIC_OCCURRENCES);
    const truncated = postsTruncated || expanded.length > occurrences.length;
    const threadRows = await this._repository.publicThreadItems(
      share,
      occurrences.map(post => post.group),
    );
    const threadByGroup = new Map<string, typeof threadRows>();
    for (const item of threadRows) {
      const rows = threadByGroup.get(item.group);
      if (rows) rows.push(item);
      else threadByGroup.set(item.group, [item]);
    }
    return {
      title: share.campaign?.name || share.brand?.name || 'Todos os posts',
      scope: share.scope,
      expiresAt: share.expiresAt,
      approvalsEnabled: share.approvalsEnabled,
      truncated,
      posts: occurrences.map(post => {
        // M10: a reply only belongs to this root when its campaign/brand/
        // integration match the root's (null = legacy child of the root).
        const related = (threadByGroup.get(post.group) ?? []).filter(item =>
          (!item.campaignId || item.campaignId === post.campaignId) &&
          (!item.brandId || item.brandId === post.brandId) &&
          (!item.integrationId || !post.integrationId || item.integrationId === post.integrationId));
        const ordered = [];
        const seen = new Set<string>();
        let parent = post.id;
        for (;;) {
          const item = related.find(row => row.parentPostId === parent && !seen.has(row.id));
          if (!item || ordered.length >= 100) break;
          seen.add(item.id); parent = item.id;
          ordered.push({ content: sanitizePostContent(item.content), media: this._media(item.image), contentRevision: item.contentRevision, delay: item.delay });
        }
        const incomplete = threadRows.length > 5000 || ordered.length !== related.length;
        const result = this._publicPost(share, post);
        return { ...result, reviewable: result.reviewable && !incomplete, thread: ordered, threadIncomplete: incomplete };
      }),
    };
  }

  private _name(value: string): string {
    const name = value.trim();
    if (!name) throw new BadRequestException('Informe seu nome.');
    if (name.length > 80) throw new BadRequestException('O nome é longo demais.');
    return name;
  }

  private async _resolveReviewPost(
    share: ShareRecord,
    reference: string,
  ): Promise<{ id: string; campaignId: string; campaignName?: string; contentRevision: number }> {
    const parsed = this._parseReference(share.token, reference);
    if (!parsed) throw new NotFoundException('Publicação indisponível.');
    const match = await this._repository.findPendingReviewPost(share, parsed.postId, parsed.revision);
    if (!match?.campaignId) throw new NotFoundException('Publicação indisponível.');
    return {
      id: match.id,
      contentRevision: match.contentRevision,
      campaignId: match.campaignId,
      campaignName: match.campaign?.name,
    };
  }

  async reviewPost(
    token: string,
    reference: string,
    action: 'approve' | 'request-changes',
    reviewerName: string,
    note?: string,
  ) {
    const share = await this._activeShare(token);
    if (!share.approvalsEnabled) throw new ForbiddenException('As aprovações por este link estão desativadas.');
    // F1-10: external approval is an editorial mutation. A read-only org's
    // public calendar stays readable, but approve/request-changes wait for
    // the plan to be regularized.
    if (await orgIsReadOnly(this._subscriptions, share.organizationId)) {
      throw new HttpException(
        READ_ONLY_MESSAGE_PT_BR,
        HttpStatus.PAYMENT_REQUIRED
      );
    }
    const name = this._name(reviewerName);
    const trimmedNote = note?.trim() || null;
    if (trimmedNote && trimmedNote.length > 2000) {
      throw new BadRequestException('A observação é longa demais.');
    }
    const { id: postId, campaignId, campaignName, contentRevision } = await this._resolveReviewPost(share, reference);
    const now = new Date();
    // M8: audit row commits in the same transaction as the transition.
    const result = await this._repository.transitionReview(
      share,
      postId,
      action,
      name,
      trimmedNote,
      now,
      contentRevision,
      {
        organizationId: share.organizationId,
        action: action === 'approve' ? 'campaign.draft.client_approve' : 'campaign.draft.client_request_changes',
        entityId: campaignId,
        entityName: campaignName || undefined,
        details: JSON.stringify({ postId, contentRevision, clientName: name }),
      },
    );
    if (!result.count) throw new HttpException('A versão mudou, já foi revisada ou o link foi revogado. Atualize o calendário.', HttpStatus.CONFLICT);
    return action === 'approve'
      ? {
          approvalStatus: 'approved',
          clientApprovedBy: name,
          clientApprovedAt: now,
        }
      : {
          approvalStatus: 'rejected',
          clientChangesRequestedBy: name,
          clientChangesRequestedAt: now,
          clientChangeNote: trimmedNote,
        };
  }
}
