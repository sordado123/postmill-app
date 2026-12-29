-- Organicat audit 2026-12-28, schema-infra remaining items (M1 minimum,
-- M7 partial, index table P1/P2). Additive only; nothing is dropped and no
-- row is deleted by this migration.
--
-- 1. organizationId FKs for PostVersion, PublicationDelivery and PilotSpend
--    (the three org columns that had no FK at all; TrialClaim stays FK-free
--    on purpose so anti-abuse claims survive org deletion). ON DELETE
--    CASCADE matches every other organization relation: deleting an org
--    erases its versions/deliveries/spends with it. Added NOT VALID for the
--    same reason as 20261228230000: pre-existing orphans must not block
--    `migrate deploy`; new orphans are impossible from apply time.
--    Follow-up per deployment: resolve orphans, then
--      ALTER TABLE "PostVersion" VALIDATE CONSTRAINT "PostVersion_organizationId_fkey";
--      ALTER TABLE "PublicationDelivery" VALIDATE CONSTRAINT "PublicationDelivery_organizationId_fkey";
--      ALTER TABLE "PilotSpend" VALIDATE CONSTRAINT "PilotSpend_organizationId_fkey";
-- 2. PilotSpend.scopeKeys: backfill NULLs to '{}' and set the column
--    default so new rows can never be NULL (a NULL crashed
--    `scopeKeys.includes(...)` in the reserve path). SET NOT NULL is
--    deliberately NOT done here (expand-contract: the destructive guard
--    never acknowledges it in place); schema declares @default([]) and a
--    later contract migration can set NOT NULL once this has deployed.
-- 3. CHECK constraints (NOT VALID, validate with the FKs above after
--    checking for violating rows) for money/confidence ranges the app
--    already enforces: negative spend/fee/cost cents and confidence
--    outside 0..1 are writer bugs, not data. SaleRecord.amountCents is
--    intentionally unchecked: refund lines are negative by design.
-- 4. FK-delete / sweep indexes (brandId-leading for Research/Production
--    brand cascades, contactId/pageId/campaignId SetNull scans, PilotEvent
--    per-run history, PilotRun lease sweep, SalesPageEvent per-page reads,
--    AgencyPortalLink expiry, stuck PublicationDelivery partial index).
--    These are phase 6-8 tables; index builds are not CONCURRENTLY (that
--    cannot run inside Prisma's migration transaction) — apply in a
--    low-traffic window if a deployment already has large tables here.
--    The Post publishOutcome index is separate and CONCURRENTLY
--    (20261229120100), following the Post precedent.
-- Composite (brandId, organizationId) tenant FKs (M1 full) remain open.

-- Backfill + default: PilotSpend.scopeKeys
UPDATE "PilotSpend" SET "scopeKeys" = '{}' WHERE "scopeKeys" IS NULL;
ALTER TABLE "PilotSpend" ALTER COLUMN "scopeKeys" SET DEFAULT '{}';

-- CreateIndex
CREATE INDEX "ResearchSource_brandId_idx" ON "ResearchSource"("brandId");
CREATE INDEX "ResearchObservation_brandId_idx" ON "ResearchObservation"("brandId");
CREATE INDEX "ResearchIdea_brandId_idx" ON "ResearchIdea"("brandId");
CREATE INDEX "ResearchStrategy_brandId_idx" ON "ResearchStrategy"("brandId");
CREATE INDEX "ResearchStrategySlot_brandId_idx" ON "ResearchStrategySlot"("brandId");
CREATE INDEX "ResearchStrategySlot_campaignId_idx" ON "ResearchStrategySlot"("campaignId");
CREATE INDEX "ProductionRecipe_brandId_idx" ON "ProductionRecipe"("brandId");
CREATE INDEX "ProductionProject_brandId_idx" ON "ProductionProject"("brandId");
CREATE INDEX "ProductionAsset_brandId_idx" ON "ProductionAsset"("brandId");
CREATE INDEX "PilotRun_status_leaseUntil_idx" ON "PilotRun"("status", "leaseUntil");
CREATE INDEX "PilotEvent_runId_createdAt_idx" ON "PilotEvent"("runId", "createdAt");
CREATE INDEX "CrmInteraction_contactId_idx" ON "CrmInteraction"("contactId");
CREATE INDEX "CrmInteraction_campaignId_idx" ON "CrmInteraction"("campaignId");
CREATE INDEX "SalesPageEvent_pageId_createdAt_idx" ON "SalesPageEvent"("pageId", "createdAt");
CREATE INDEX "SalesPageEvent_contactId_idx" ON "SalesPageEvent"("contactId");
CREATE INDEX "AbExperiment_pageId_idx" ON "AbExperiment"("pageId");
CREATE INDEX "SaleRecord_contactId_idx" ON "SaleRecord"("contactId");
CREATE INDEX "AgencyPortalLink_expiresAt_idx" ON "AgencyPortalLink"("expiresAt");
CREATE INDEX "PublicationDelivery_stuck_idx" ON "PublicationDelivery"("status", "createdAt") WHERE "status" IN ('started', 'unknown');

-- AddForeignKey
-- schema-guard: data-precheck FK added NOT VALID, so existing orphan rows cannot fail the apply; orphans are resolved by operator decision and the constraint validated afterwards (see header)
ALTER TABLE "PostVersion" ADD CONSTRAINT "PostVersion_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
-- schema-guard: data-precheck FK added NOT VALID, so existing orphan rows cannot fail the apply; orphans are resolved by operator decision and the constraint validated afterwards (see header)
ALTER TABLE "PublicationDelivery" ADD CONSTRAINT "PublicationDelivery_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
-- schema-guard: data-precheck FK added NOT VALID, so existing orphan rows cannot fail the apply; orphans are resolved by operator decision and the constraint validated afterwards (see header)
ALTER TABLE "PilotSpend" ADD CONSTRAINT "PilotSpend_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;

-- CheckConstraints (NOT VALID; validate after checking for violating rows)
ALTER TABLE "PilotSpend" ADD CONSTRAINT "PilotSpend_reservedCents_nonnegative" CHECK ("reservedCents" >= 0) NOT VALID;
ALTER TABLE "PilotSpend" ADD CONSTRAINT "PilotSpend_actualCents_nonnegative" CHECK ("actualCents" IS NULL OR "actualCents" >= 0) NOT VALID;
ALTER TABLE "ResearchSource" ADD CONSTRAINT "ResearchSource_feeCents_nonnegative" CHECK ("feeCents" IS NULL OR "feeCents" >= 0) NOT VALID;
ALTER TABLE "ResearchStrategySlot" ADD CONSTRAINT "ResearchStrategySlot_estimatedCostCents_nonnegative" CHECK ("estimatedCostCents" IS NULL OR "estimatedCostCents" >= 0) NOT VALID;
ALTER TABLE "ResearchObservation" ADD CONSTRAINT "ResearchObservation_windowHours_nonnegative" CHECK ("windowHours" >= 0) NOT VALID;
ALTER TABLE "CrmInteraction" ADD CONSTRAINT "CrmInteraction_confidence_range" CHECK ("confidence" >= 0 AND "confidence" <= 1) NOT VALID;
