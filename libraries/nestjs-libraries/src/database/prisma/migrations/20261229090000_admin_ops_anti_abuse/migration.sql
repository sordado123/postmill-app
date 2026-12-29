-- Organicat Phase 9 slice A (F9-01/F9-02): additive operator tables only.
-- Coupons/redemptions, plan grants, impersonation sessions, abuse cases.
-- No existing table is altered.

CREATE TABLE "AdminCoupon" (
    "id" TEXT NOT NULL, "code" TEXT NOT NULL, "kind" TEXT NOT NULL,
    "value" INTEGER NOT NULL, "tier" TEXT, "maxRedemptions" INTEGER,
    "redeemedCount" INTEGER NOT NULL DEFAULT 0,
    "validFrom" TIMESTAMP(3), "validUntil" TIMESTAMP(3),
    "active" BOOLEAN NOT NULL DEFAULT true, "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AdminCoupon_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AdminCoupon_code_key" ON "AdminCoupon"("code");

CREATE TABLE "AdminCouponRedemption" (
    "id" TEXT NOT NULL, "couponId" TEXT NOT NULL, "organizationId" TEXT NOT NULL,
    "redeemedById" TEXT NOT NULL, "tier" TEXT NOT NULL,
    "priceCents" INTEGER NOT NULL, "discountCents" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AdminCouponRedemption_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AdminCouponRedemption_couponId_organizationId_key"
    ON "AdminCouponRedemption"("couponId", "organizationId");
CREATE INDEX "AdminCouponRedemption_organizationId_idx" ON "AdminCouponRedemption"("organizationId");

CREATE TABLE "PlanGrant" (
    "id" TEXT NOT NULL, "organizationId" TEXT NOT NULL, "tier" TEXT NOT NULL,
    "reason" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'PENDING',
    "grantedById" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3), "endedAt" TIMESTAMP(3),
    "endedById" TEXT, "endReason" TEXT, "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PlanGrant_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "PlanGrant_organizationId_status_idx" ON "PlanGrant"("organizationId", "status");
CREATE INDEX "PlanGrant_status_expiresAt_idx" ON "PlanGrant"("status", "expiresAt");

CREATE TABLE "ImpersonationSession" (
    "id" TEXT NOT NULL, "actorId" TEXT NOT NULL, "targetUserId" TEXT NOT NULL,
    "organizationId" TEXT, "reason" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL, "endedAt" TIMESTAMP(3), "endReason" TEXT,
    CONSTRAINT "ImpersonationSession_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ImpersonationSession_actorId_startedAt_idx" ON "ImpersonationSession"("actorId", "startedAt");
CREATE INDEX "ImpersonationSession_targetUserId_startedAt_idx" ON "ImpersonationSession"("targetUserId", "startedAt");
CREATE INDEX "ImpersonationSession_endedAt_expiresAt_idx" ON "ImpersonationSession"("endedAt", "expiresAt");

CREATE TABLE "AbuseCase" (
    "id" TEXT NOT NULL, "organizationId" TEXT NOT NULL, "integrationId" TEXT,
    "level" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'OPEN',
    "reasons" JSONB NOT NULL DEFAULT '[]', "signals" JSONB NOT NULL DEFAULT '{}',
    "containmentUntil" TIMESTAMP(3), "notifiedAt" TIMESTAMP(3),
    "reviewedById" TEXT, "reviewedAt" TIMESTAMP(3), "reviewNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AbuseCase_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AbuseCase_organizationId_status_idx" ON "AbuseCase"("organizationId", "status");
CREATE INDEX "AbuseCase_status_containmentUntil_idx" ON "AbuseCase"("status", "containmentUntil");

ALTER TABLE "AdminCouponRedemption" ADD CONSTRAINT "AdminCouponRedemption_couponId_fkey"
    FOREIGN KEY ("couponId") REFERENCES "AdminCoupon"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AdminCouponRedemption" ADD CONSTRAINT "AdminCouponRedemption_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PlanGrant" ADD CONSTRAINT "PlanGrant_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AbuseCase" ADD CONSTRAINT "AbuseCase_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
