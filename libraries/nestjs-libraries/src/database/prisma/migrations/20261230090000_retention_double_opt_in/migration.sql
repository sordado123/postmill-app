-- Organicat Front C (decisão do João, 2026-12-28): retenção de 90 dias após
-- o cancelamento/fim do período + double opt-in obrigatório para leads de
-- página pública. Additive only; written, NOT applied here.
--
-- 1. CrmContact double opt-in columns: only the SHA-256 hash of the
--    confirmation token is stored (never the token), with expiry and the
--    resend-throttle counters. All nullable/defaulted: existing contacts
--    keep their current consentStatus untouched.
-- 2. LegalHold: while a hold is ACTIVE the org-data retention purge skips
--    the organization. organizationId is a scalar with NO foreign key so
--    the hold record survives the purge it delayed (same pattern as
--    ErasureTombstone).

-- AlterTable
ALTER TABLE "CrmContact" ADD COLUMN "optInTokenHash" TEXT;
ALTER TABLE "CrmContact" ADD COLUMN "optInTokenExpiresAt" TIMESTAMP(3);
ALTER TABLE "CrmContact" ADD COLUMN "optInLastSentAt" TIMESTAMP(3);
ALTER TABLE "CrmContact" ADD COLUMN "optInSendCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "CrmContact" ADD COLUMN "optInSendWindowStartAt" TIMESTAMP(3);
ALTER TABLE "CrmContact" ADD COLUMN "optInConfirmedAt" TIMESTAMP(3);

-- CreateIndex
CREATE UNIQUE INDEX "CrmContact_optInTokenHash_key" ON "CrmContact"("optInTokenHash");

-- CreateTable
CREATE TABLE "LegalHold" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "releasedAt" TIMESTAMP(3),
    "releasedById" TEXT,

    CONSTRAINT "LegalHold_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LegalHold_organizationId_status_idx" ON "LegalHold"("organizationId", "status");
CREATE INDEX "LegalHold_status_createdAt_idx" ON "LegalHold"("status", "createdAt");
