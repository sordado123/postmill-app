import {
  BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException,
} from '@nestjs/common';
import {
  CONTAINMENT_MINUTES, classifySubscription, couponSchema, evaluateBulkPublishing,
  evaluateCoupon, expireGrantSchema, grantExpiry, grantPlanSchema,
  impersonationExpiry, impersonationSchema, summarizeAdminTotals,
} from '@postmill-ai/helpers/organicat/admin-ops';
import { AdminOpsRepository } from '@postmill-ai/nestjs-libraries/database/prisma/admin-ops/admin-ops.repository';
import { AuditService } from '@postmill-ai/nestjs-libraries/database/prisma/audit/audit.service';
import { NotificationService } from '@postmill-ai/nestjs-libraries/database/prisma/notifications/notification.service';
import { pricing } from '@postmill-ai/nestjs-libraries/database/prisma/subscriptions/pricing';
import { PaymentsService } from '@postmill-ai/nestjs-libraries/payments/payments.service';

/**
 * Organicat Phase 9 slice A — operator surface (F9-01) + anti-abuse (F9-02).
 * Every method assumes the caller already passed SuperAdminGuard (controller
 * layer); the service still refuses a non-super-admin actor defensively.
 * Reuses the existing grant path (PaymentsService.grantSubscription cancels
 * the vendor subscription first) and AuditLog; adds totals, coupons,
 * grant expiry, audited impersonation sessions and bulk-publishing
 * detection/containment on top. No vendor call beyond the existing grant.
 */
@Injectable()
export class AdminOpsService {
  private readonly _logger = new Logger(AdminOpsService.name);

  constructor(
    private _repo: AdminOpsRepository,
    private _payments: PaymentsService,
    private _audit: AuditService,
    private _notifications: NotificationService
  ) {}

  private _assertOperator(actor: { id: string; isSuperAdmin?: boolean }) {
    if (!actor?.isSuperAdmin) throw new ForbiddenException('Acesso restrito ao operador da plataforma.');
  }

  private _prices() {
    return Object.fromEntries(
      Object.entries(pricing).map(([tier, plan]) => [
        tier,
        { monthCents: plan.month_price * 100, yearCents: plan.year_price * 100 },
      ])
    );
  }

  private async _auditOrThrow(data: Parameters<AuditService['create']>[0]) {
    // Privileged actions fail closed: no audit row, no action claimed done.
    await this._audit.create(data);
  }

  // ---- F9-01 overview / organizations / jobs -------------------------------

  async overview(actor: { id: string; isSuperAdmin?: boolean }, now = new Date()) {
    this._assertOperator(actor);
    const dayAgo = new Date(now.getTime() - 86400000);
    const [orgCount, userCount, unverified, subs, jobs, failedJobs, stuckJobs,
      errors24h, coupons, grants, abuse, impersonations, trialClaims, lifetimeRedeemed] =
      await Promise.all([
        this._repo.organizationCount(),
        this._repo.userCount(),
        this._repo.unverifiedUserCount(),
        this._repo.subscriptions(),
        this._repo.recentJobRuns(50),
        this._repo.failedJobCount(dayAgo),
        this._repo.stuckJobCount(new Date(now.getTime() - 30 * 60000)),
        this._repo.errorCount(dayAgo),
        this._repo.coupons(),
        this._repo.grants('ACTIVE'),
        this._repo.abuseCases('OPEN'),
        this._repo.activeImpersonationCount(now),
        this._repo.trialClaimCount(),
        this._repo.lifetimeCodesRedeemed(),
      ]);
    const totals = summarizeAdminTotals(orgCount, subs.map(({ organization, ...sub }) => ({
      ...sub, isTrailing: organization?.isTrailing,
    })), this._prices(), now);
    return {
      generatedAt: now,
      totals,
      users: { total: userCount, emailUnverified: unverified },
      jobs: {
        recent: jobs, failed24h: failedJobs, stuckRunning: stuckJobs,
        publishErrors24h: errors24h,
      },
      coupons: {
        active: coupons.filter((c) => c.active).length,
        redeemed: coupons.reduce((sum, c) => sum + c.redeemedCount, 0),
        lifetimeCodesRedeemed: lifetimeRedeemed,
      },
      grants: { active: grants.length },
      abuse: { openCases: abuse.length, containing: abuse.filter((c) => c.level === 'CONTAIN').length },
      impersonations: { active: impersonations },
      trialClaims,
    };
  }

  async listOrganizations(
    actor: { id: string; isSuperAdmin?: boolean },
    opts: { search?: string; limit?: number; offset?: number },
    now = new Date()
  ) {
    this._assertOperator(actor);
    const take = Math.min(Math.max(opts.limit ?? 50, 1), 200);
    const skip = Math.max(opts.offset ?? 0, 0);
    const orgs = await this._repo.listOrganizations(opts.search?.trim() || undefined, take, skip);
    return orgs.map((org: any) => ({
      ...org,
      subscriptionStatus: classifySubscription(
        org.subscription ? { ...org.subscription, organizationId: org.id, isTrailing: org.isTrailing } : null, now
      ),
    }));
  }

  // ---- F9-01 plan grants -----------------------------------------------------

  async grantPlan(
    actor: { id: string; isSuperAdmin?: boolean },
    orgId: string,
    input: unknown,
    now = new Date()
  ) {
    this._assertOperator(actor);
    const parsed = grantPlanSchema.safeParse(input);
    if (!parsed.success) throw new BadRequestException(parsed.error.issues[0]?.message ?? 'Dados inválidos.');
    const org = await this._repo.organization(orgId);
    if (!org) throw new NotFoundException('Organização não encontrada.');
    const expiresAt = grantExpiry(now, parsed.data.days ?? null);
    const grant = await this._repo.createGrant({
      organizationId: orgId, tier: parsed.data.tier, reason: parsed.data.reason,
      grantedById: actor.id, startsAt: now, expiresAt, status: 'PENDING',
    });
    try {
      // Existing operator path: cancels any live vendor subscription first,
      // refuses lifetime rows, audits the grant itself.
      await this._payments.grantSubscription(orgId, actor.id, parsed.data.tier as any);
      if (expiresAt) {
        const { count } = await this._repo.setManualSubscriptionEnd(orgId, expiresAt);
        if (!count) throw new Error('Assinatura manual não encontrada após a concessão.');
      }
    } catch (err) {
      await this._repo.updateGrant(grant.id, {
        status: 'FAILED', lastError: (err as Error)?.message ?? String(err),
      });
      throw err;
    }
    await this._repo.updateGrant(grant.id, { status: 'ACTIVE' });
    await this._auditOrThrow({
      organizationId: orgId, userId: actor.id, action: 'admin.plan_grant',
      entity: 'plan_grant', entityId: grant.id,
      details: JSON.stringify({ tier: parsed.data.tier, reason: parsed.data.reason, expiresAt }),
    });
    return this._repo.grant(grant.id);
  }

  async expireGrant(
    actor: { id: string; isSuperAdmin?: boolean },
    grantId: string,
    input: unknown,
    now = new Date()
  ) {
    this._assertOperator(actor);
    const parsed = expireGrantSchema.safeParse(input);
    if (!parsed.success) throw new BadRequestException(parsed.error.issues[0]?.message ?? 'Dados inválidos.');
    const grant = await this._repo.grant(grantId);
    if (!grant) throw new NotFoundException('Concessão não encontrada.');
    if (grant.status !== 'ACTIVE') {
      throw new BadRequestException(`Concessão já está ${grant.status.toLowerCase()}.`);
    }
    // End the manual subscription now (manual + trialEndsAt<=now is dead in
    // the liveness rule). If the org meanwhile bought a vendor plan, the
    // update matches nothing and the paid plan is left untouched.
    const { count } = await this._repo.setManualSubscriptionEnd(grant.organizationId, now);
    await this._repo.updateGrant(grantId, {
      status: 'REVOKED', endedAt: now, endedById: actor.id, endReason: parsed.data.reason,
    });
    await this._auditOrThrow({
      organizationId: grant.organizationId, userId: actor.id, action: 'admin.plan_grant_expire',
      entity: 'plan_grant', entityId: grantId,
      details: JSON.stringify({ reason: parsed.data.reason, subscriptionEnded: count === 1 }),
    });
    return { ...(await this._repo.grant(grantId)), subscriptionEnded: count === 1 };
  }

  listGrants(actor: { id: string; isSuperAdmin?: boolean }, status?: string) {
    this._assertOperator(actor);
    return this._repo.grants(status);
  }

  // ---- F9-01 coupons -----------------------------------------------------------

  async createCoupon(actor: { id: string; isSuperAdmin?: boolean }, input: unknown) {
    this._assertOperator(actor);
    const parsed = couponSchema.safeParse(input);
    if (!parsed.success) throw new BadRequestException(parsed.error.issues[0]?.message ?? 'Dados inválidos.');
    if (await this._repo.couponByCode(parsed.data.code)) {
      throw new BadRequestException('Já existe um cupom com este código.');
    }
    const coupon = await this._repo.createCoupon({
      code: parsed.data.code, kind: parsed.data.kind, value: parsed.data.value,
      tier: parsed.data.tier ?? null, maxRedemptions: parsed.data.maxRedemptions ?? null,
      validFrom: parsed.data.validFrom ?? null, validUntil: parsed.data.validUntil ?? null,
      createdById: actor.id,
    });
    await this._auditOrThrow({
      organizationId: null, userId: actor.id,
      action: 'admin.coupon_create', entity: 'admin_coupon', entityId: coupon.id,
      details: JSON.stringify({ code: coupon.code, kind: coupon.kind, value: coupon.value }),
    });
    return coupon;
  }

  listCoupons(actor: { id: string; isSuperAdmin?: boolean }) {
    this._assertOperator(actor);
    return this._repo.coupons();
  }

  async deactivateCoupon(actor: { id: string; isSuperAdmin?: boolean }, couponId: string) {
    this._assertOperator(actor);
    const { count } = await this._repo.deactivateCoupon(couponId);
    if (!count) throw new NotFoundException('Cupom não encontrado ou já desativado.');
    return { id: couponId, active: false };
  }

  /**
   * Redeem a coupon for an org. Records the discount entitlement for the
   * org's current/target tier; applying it to a vendor charge stays with the
   * billing provider flow (no provider coupon API is wired in this slice).
   */
  async redeemCoupon(
    actor: { id: string; isSuperAdmin?: boolean },
    orgId: string,
    code: string,
    tier: string,
    now = new Date()
  ) {
    this._assertOperator(actor);
    const org = await this._repo.organization(orgId);
    if (!org) throw new NotFoundException('Organização não encontrada.');
    const plan = (pricing as any)[tier];
    if (!plan) throw new BadRequestException('Plano inválido.');
    const coupon = await this._repo.couponByCode((code ?? '').trim().toUpperCase());
    const already = coupon ? !!(await this._repo.redemption(coupon.id, orgId)) : false;
    const verdict = evaluateCoupon(coupon as any, {
      tier, priceCents: plan.month_price * 100, now, alreadyRedeemedByOrg: already,
    });
    if (verdict.ok === false) throw new BadRequestException(verdict.error);
    if (!(await this._repo.claimCouponSlot(coupon!.id, coupon!.maxRedemptions))) {
      throw new BadRequestException('Cupom esgotado.');
    }
    try {
      const redemption = await this._repo.createRedemption({
        couponId: coupon!.id, organizationId: orgId, redeemedById: actor.id,
        tier, priceCents: plan.month_price * 100, discountCents: verdict.discountCents,
      });
      await this._auditOrThrow({
        organizationId: orgId, userId: actor.id, action: 'admin.coupon_redeem',
        entity: 'admin_coupon', entityId: coupon!.id,
        details: JSON.stringify({ code: coupon!.code, tier, discountCents: verdict.discountCents }),
      });
      return { redemption, discountCents: verdict.discountCents, finalCents: verdict.finalCents };
    } catch (err) {
      await this._repo.releaseCouponSlot(coupon!.id).catch(() => undefined);
      throw err;
    }
  }

  // ---- F9-01 impersonation (reason / start / end audited) ----------------------

  async startImpersonation(
    actor: { id: string; isSuperAdmin?: boolean },
    organizationId: string | null,
    input: unknown,
    now = new Date()
  ) {
    this._assertOperator(actor);
    const parsed = impersonationSchema.safeParse(input);
    if (!parsed.success) throw new BadRequestException(parsed.error.issues[0]?.message ?? 'Dados inválidos.');
    if (parsed.data.targetUserId === actor.id) {
      throw new BadRequestException('Não é possível impersonar a si mesmo.');
    }
    const session = await this._repo.createImpersonation({
      actorId: actor.id, targetUserId: parsed.data.targetUserId,
      organizationId, reason: parsed.data.reason,
      startedAt: now, expiresAt: impersonationExpiry(now, parsed.data.minutes),
    });
    // Fail closed: if the audit write fails, close the session and refuse.
    try {
      await this._auditOrThrow({
        organizationId, userId: actor.id,
        action: 'user.impersonate.start', entity: 'user',
        entityId: parsed.data.targetUserId,
        details: JSON.stringify({
          sessionId: session.id, reason: parsed.data.reason,
          startedAt: session.startedAt, expiresAt: session.expiresAt,
        }),
      });
    } catch (err) {
      await this._repo.endImpersonations(actor.id, parsed.data.targetUserId, 'audit_failed', now)
        .catch(() => undefined);
      throw err;
    }
    return session;
  }

  async endImpersonation(
    actor: { id: string; isSuperAdmin?: boolean },
    targetUserId: string | undefined,
    organizationId: string | null,
    endReason = 'operator_ended',
    now = new Date()
  ) {
    this._assertOperator(actor);
    const { count } = await this._repo.endImpersonations(actor.id, targetUserId, endReason, now);
    if (count) {
      await this._auditOrThrow({
        organizationId, userId: actor.id,
        action: 'user.impersonate.end', entity: 'user', entityId: targetUserId,
        details: JSON.stringify({ endedSessions: count, endReason, endedAt: now }),
      }).catch((err) => this._logger.warn(`impersonation end audit: ${(err as Error)?.message}`));
    }
    return { ended: count };
  }

  listImpersonations(actor: { id: string; isSuperAdmin?: boolean }) {
    this._assertOperator(actor);
    return this._repo.impersonations();
  }

  // ---- F9-02 anti-abuse ----------------------------------------------------------

  /**
   * Evaluate one org's last-hour publishing velocity. WARN notifies the org;
   * CONTAIN additionally pauses new schedule/now posts (org-wide, or only the
   * flooding channel) for CONTAINMENT_MINUTES. Every transition is audited
   * and reviewable; releasing is an operator action with a note.
   */
  async evaluateAbuse(
    actor: { id: string; isSuperAdmin?: boolean },
    orgId: string,
    now = new Date()
  ) {
    this._assertOperator(actor);
    const org = await this._repo.organization(orgId);
    if (!org) throw new NotFoundException('Organização não encontrada.');
    const sub = await this._repo.subscription(orgId);
    const postsPerMonth = (pricing as any)[sub?.subscriptionTier ?? 'STARTER']?.posts_per_month ?? 100;
    const signals = await this._repo.bulkSignals(orgId, new Date(now.getTime() - 3600000));
    const verdict = evaluateBulkPublishing({ ...signals, postsPerMonth });
    if (verdict.level === 'NONE') return { verdict, signals, case: null };

    // Channel-scoped containment only when a single channel is the flood and
    // the org as a whole is not; identical-content floods are org-wide.
    const channelScoped =
      verdict.level === 'CONTAIN' &&
      signals.channelLastHour > verdict.thresholds.containChannel &&
      signals.orgLastHour <= verdict.thresholds.containOrg &&
      signals.identicalLastHour < 20;
    const containmentUntil = verdict.level === 'CONTAIN'
      ? new Date(now.getTime() + CONTAINMENT_MINUTES * 60000) : null;

    const existing = await this._repo.openAbuseCase(orgId);
    let abuseCase: any;
    if (existing) {
      await this._repo.updateAbuseCase(existing.id, {
        level: verdict.level, reasons: verdict.reasons as any, signals: signals as any,
        integrationId: channelScoped ? signals.channelId : null,
        ...(containmentUntil ? { containmentUntil } : {}),
      });
      abuseCase = await this._repo.abuseCase(existing.id);
    } else {
      abuseCase = await this._repo.createAbuseCase({
        organizationId: orgId, level: verdict.level, reasons: verdict.reasons as any,
        signals: signals as any,
        integrationId: channelScoped ? signals.channelId : null,
        containmentUntil,
      });
    }

    await this._auditOrThrow({
      organizationId: orgId, userId: actor.id, action: 'admin.abuse_detected',
      entity: 'abuse_case', entityId: abuseCase.id,
      details: JSON.stringify({ level: verdict.level, reasons: verdict.reasons, containmentUntil }),
    });

    // Aviso à organização (uma vez por caso aberto, salvo escalada p/ contenção).
    const shouldNotify = !abuseCase.notifiedAt || verdict.level === 'CONTAIN';
    if (shouldNotify) {
      try {
        await this._notifications.notify({
          orgId, category: 'announcements' as any, override: true,
          title: verdict.level === 'CONTAIN'
            ? 'Publicações pausadas temporariamente'
            : 'Volume de publicações acima do usual',
          message: verdict.level === 'CONTAIN'
            ? `Detectamos publicação em massa (${verdict.reasons.join(' ')}). Novos agendamentos ficam pausados até ${containmentUntil?.toLocaleString('pt-BR')}. Se foi um lote legítimo, fale com o suporte.`
            : `Detectamos um volume incomum de publicações (${verdict.reasons.join(' ')}). Se continuar, os agendamentos podem ser pausados temporariamente.`,
          channels: { inApp: true, email: true, push: false } as any,
        } as any);
        await this._repo.updateAbuseCase(abuseCase.id, { notifiedAt: now });
        abuseCase = await this._repo.abuseCase(abuseCase.id);
      } catch (err) {
        this._logger.warn(`abuse notify org ${orgId}: ${(err as Error)?.message}`);
      }
    }
    return { verdict, signals, case: abuseCase };
  }

  async reviewAbuseCase(
    actor: { id: string; isSuperAdmin?: boolean },
    caseId: string,
    input: { release?: boolean; note?: string },
    now = new Date()
  ) {
    this._assertOperator(actor);
    const note = (input?.note ?? '').trim();
    if (note.length < 8) throw new BadRequestException('Informe uma nota de revisão com pelo menos 8 caracteres.');
    const abuseCase = await this._repo.abuseCase(caseId);
    if (!abuseCase) throw new NotFoundException('Caso não encontrado.');
    if (abuseCase.status !== 'OPEN') throw new BadRequestException('Caso já revisado.');
    const status = input.release ? 'RELEASED' : 'REVIEWED';
    await this._repo.updateAbuseCase(caseId, {
      status, reviewedById: actor.id, reviewedAt: now, reviewNote: note,
      ...(input.release ? { containmentUntil: now } : {}),
    });
    await this._auditOrThrow({
      organizationId: abuseCase.organizationId, userId: actor.id,
      action: input.release ? 'admin.abuse_release' : 'admin.abuse_review',
      entity: 'abuse_case', entityId: caseId,
      details: JSON.stringify({ note, level: abuseCase.level }),
    });
    return this._repo.abuseCase(caseId);
  }

  listAbuseCases(actor: { id: string; isSuperAdmin?: boolean }, status?: string) {
    this._assertOperator(actor);
    return this._repo.abuseCases(status);
  }

  /** Enforcement probe used by the publishing path (no operator needed). */
  activeContainment(orgId: string, integrationIds: string[], now = new Date()) {
    return this._repo.activeContainment(orgId, integrationIds, now);
  }
}
