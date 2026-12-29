import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaRepository } from '../prisma.service';

type Models =
  | 'organization' | 'user' | 'subscription' | 'adminCoupon'
  | 'adminCouponRedemption' | 'planGrant' | 'impersonationSession'
  | 'abuseCase' | 'inngestFunctionRun' | 'errors' | 'post' | 'integration'
  | 'trialClaim' | 'usedCodes';

/** Phase 9 slice A persistence. Only repositories touch Prisma. */
@Injectable()
export class AdminOpsRepository {
  constructor(private db: PrismaRepository<Models>) {}
  private get m() { return this.db.model; }

  organizationCount() { return this.m.organization.count(); }
  userCount() { return this.m.user.count(); }
  unverifiedUserCount() {
    return this.m.user.count({ where: { emailVerified: false } });
  }
  subscriptions() {
    return this.m.subscription.findMany({
      select: {
        organization: { select: { isTrailing: true } },
        organizationId: true, subscriptionTier: true, provider: true,
        period: true, isLifetime: true, trialEndsAt: true,
        gracePeriodEnd: true, cancelAt: true, deletedAt: true,
        currentPeriodEnd: true,
      },
    });
  }
  subscription(orgId: string) {
    return this.m.subscription.findUnique({ where: { organizationId: orgId } });
  }
  organization(orgId: string) {
    return this.m.organization.findUnique({
      where: { id: orgId },
      select: { id: true, name: true, createdAt: true, pausedAt: true, isTrailing: true, allowTrial: true },
    });
  }
  listOrganizations(search: string | undefined, take: number, skip: number) {
    return this.m.organization.findMany({
      where: search
        ? { OR: [{ name: { contains: search, mode: 'insensitive' } }, { id: search }] }
        : undefined,
      orderBy: { createdAt: 'desc' },
      take, skip,
      select: {
        id: true, name: true, createdAt: true, pausedAt: true, isTrailing: true,
        subscription: {
          select: {
            subscriptionTier: true, provider: true, period: true, isLifetime: true,
            trialEndsAt: true, gracePeriodEnd: true, cancelAt: true,
            currentPeriodEnd: true, deletedAt: true,
          },
        },
        _count: { select: { users: true, Integration: true, post: true } },
      },
    });
  }

  /** Set/clear the scheduled end of a manual (grant/trial) subscription. */
  setManualSubscriptionEnd(orgId: string, end: Date | null) {
    return this.m.subscription.updateMany({
      where: { organizationId: orgId, provider: 'manual', isLifetime: false },
      data: { cancelAt: end, trialEndsAt: end },
    });
  }

  // Coupons
  coupons() { return this.m.adminCoupon.findMany({ orderBy: { createdAt: 'desc' }, take: 200 }); }
  couponByCode(code: string) { return this.m.adminCoupon.findUnique({ where: { code } }); }
  createCoupon(data: Prisma.AdminCouponUncheckedCreateInput) {
    return this.m.adminCoupon.create({ data });
  }
  deactivateCoupon(id: string) {
    return this.m.adminCoupon.updateMany({ where: { id, active: true }, data: { active: false } });
  }
  redemption(couponId: string, orgId: string) {
    return this.m.adminCouponRedemption.findUnique({
      where: { couponId_organizationId: { couponId, organizationId: orgId } },
    });
  }
  /** Atomic claim of one redemption slot; false when exhausted/deactivated. */
  async claimCouponSlot(couponId: string, maxRedemptions: number | null) {
    const result = await this.m.adminCoupon.updateMany({
      where: {
        id: couponId, active: true,
        ...(maxRedemptions != null ? { redeemedCount: { lt: maxRedemptions } } : {}),
      },
      data: { redeemedCount: { increment: 1 } },
    });
    return result.count === 1;
  }
  releaseCouponSlot(couponId: string) {
    return this.m.adminCoupon.updateMany({
      where: { id: couponId, redeemedCount: { gt: 0 } },
      data: { redeemedCount: { decrement: 1 } },
    });
  }
  createRedemption(data: Prisma.AdminCouponRedemptionUncheckedCreateInput) {
    return this.m.adminCouponRedemption.create({ data });
  }
  lifetimeCodesRedeemed() { return this.m.usedCodes.count(); }

  // Plan grants
  createGrant(data: Prisma.PlanGrantUncheckedCreateInput) {
    return this.m.planGrant.create({ data });
  }
  grant(id: string) { return this.m.planGrant.findUnique({ where: { id } }); }
  grants(status?: string) {
    return this.m.planGrant.findMany({
      where: status ? { status } : undefined,
      orderBy: { createdAt: 'desc' }, take: 200,
    });
  }
  updateGrant(id: string, data: Prisma.PlanGrantUncheckedUpdateManyInput) {
    return this.m.planGrant.updateMany({ where: { id }, data });
  }

  // Impersonation
  createImpersonation(data: Prisma.ImpersonationSessionUncheckedCreateInput) {
    return this.m.impersonationSession.create({ data });
  }
  impersonations(take = 100) {
    return this.m.impersonationSession.findMany({ orderBy: { startedAt: 'desc' }, take });
  }
  async hasActiveImpersonation(actorId: string, targetUserId: string, now: Date) {
    const count = await this.m.impersonationSession.count({
      where: { actorId, targetUserId, endedAt: null, expiresAt: { gt: now } },
    });
    return count > 0;
  }
  activeImpersonationCount(now: Date) {
    return this.m.impersonationSession.count({
      where: { endedAt: null, expiresAt: { gt: now } },
    });
  }
  /** End every still-open session of this actor (optionally one target). */
  endImpersonations(actorId: string, targetUserId: string | undefined, endReason: string, now: Date) {
    return this.m.impersonationSession.updateMany({
      where: {
        actorId, endedAt: null,
        ...(targetUserId ? { targetUserId } : {}),
      },
      data: { endedAt: now, endReason },
    });
  }

  // Jobs / errors (F9-01 operar jobs)
  recentJobRuns(take = 50) {
    return this.m.inngestFunctionRun.findMany({ orderBy: { updatedAt: 'desc' }, take });
  }
  failedJobCount(since: Date) {
    return this.m.inngestFunctionRun.count({
      where: { status: 'failed', updatedAt: { gte: since } },
    });
  }
  stuckJobCount(startedBefore: Date) {
    return this.m.inngestFunctionRun.count({
      where: { status: 'running', startedAt: { lt: startedBefore } },
    });
  }
  errorCount(since: Date) {
    return this.m.errors.count({ where: { createdAt: { gte: since } } });
  }
  trialClaimCount() { return this.m.trialClaim.count(); }

  // Anti-abuse signals (F9-02)
  async bulkSignals(orgId: string, since: Date) {
    const where = {
      organizationId: orgId, deletedAt: null,
      creationMethod: { not: 'IMPORT' as const },
      OR: [{ createdAt: { gte: since } }, { publishDate: { gte: since } }],
    };
    const [orgLastHour, byChannel, identical] = await Promise.all([
      this.m.post.count({ where }),
      this.m.post.groupBy({
        by: ['integrationId'], where: { ...where, integrationId: { not: null } },
        _count: { _all: true }, orderBy: { _count: { integrationId: 'desc' } }, take: 1,
      }),
      this.m.post.groupBy({
        by: ['content'], where,
        _count: { _all: true }, orderBy: { _count: { content: 'desc' } }, take: 1,
      }),
    ]);
    return {
      orgLastHour,
      channelLastHour: byChannel[0]?._count._all ?? 0,
      channelId: byChannel[0]?.integrationId ?? null,
      identicalLastHour: identical[0]?._count._all ?? 0,
    };
  }
  openAbuseCase(orgId: string) {
    return this.m.abuseCase.findFirst({
      where: { organizationId: orgId, status: 'OPEN' },
      orderBy: { createdAt: 'desc' },
    });
  }
  createAbuseCase(data: Prisma.AbuseCaseUncheckedCreateInput) {
    return this.m.abuseCase.create({ data });
  }
  updateAbuseCase(id: string, data: Prisma.AbuseCaseUncheckedUpdateManyInput) {
    return this.m.abuseCase.updateMany({ where: { id }, data });
  }
  abuseCase(id: string) { return this.m.abuseCase.findUnique({ where: { id } }); }
  abuseCases(status?: string) {
    return this.m.abuseCase.findMany({
      where: status ? { status } : undefined,
      orderBy: { createdAt: 'desc' }, take: 200,
    });
  }
  /** Active containment for org (optionally channel-scoped case). */
  activeContainment(orgId: string, integrationIds: string[], now: Date) {
    return this.m.abuseCase.findFirst({
      where: {
        organizationId: orgId, status: 'OPEN', level: 'CONTAIN',
        containmentUntil: { gt: now },
        OR: [
          { integrationId: null },
          ...(integrationIds.length ? [{ integrationId: { in: integrationIds } }] : []),
        ],
      },
      orderBy: { containmentUntil: 'desc' },
      select: { id: true, integrationId: true, containmentUntil: true, reasons: true },
    });
  }
}
