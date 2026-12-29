-- Organicat audit 2026-12-28, top-10 item 9 (schema-infra H1): brandId FKs for
-- the 9 Pilot/Commerce models that carried it as a bare scalar.
--
-- ON DELETE CASCADE for all nine, matching Research/Production: deleting a
-- brand erases its CRM contacts/interactions (PII), sales pages/experiments/
-- sale records, automation rules, agency portal links and personalization in
-- the same transaction, and deletes its PilotOperation rows (runs/events/
-- spends cascade from the operation), so the autopilot scheduler can no
-- longer claim work for a deleted brand. Export anything that must be
-- retained (e.g. sale records) BEFORE deleting the brand; there is no
-- retention/archive step.
--
-- The FKs are added NOT VALID on purpose (expand step, no data loss):
-- rows orphaned by a brand deletion that happened before this migration
-- would make a plain ADD FOREIGN KEY fail and block `migrate deploy` at
-- boot. NOT VALID skips the scan of existing rows but enforces the FK for
-- every new insert/update and fires ON DELETE CASCADE immediately.
-- This migration deletes NO orphan rows: what to do with pre-existing
-- orphans (export, reassign to another brand, or delete) is an operator
-- decision, not a migration side effect.
--
-- Required follow-up per deployment, after this migration applies:
--   1. Find orphans, e.g. for each table below:
--        SELECT count(*) FROM "CrmContact" c
--        WHERE NOT EXISTS (SELECT 1 FROM "AIBrandProfile" b WHERE b.id = c."brandId");
--      (An enabled orphan PilotOperation is the urgent one: disable or
--      delete it first, it can still be claimed by the scheduler.)
--   2. Resolve them by the operator decision above.
--   3. Validate each constraint (SHARE UPDATE EXCLUSIVE lock; reads/writes
--      continue while it scans):
--        ALTER TABLE "PilotOperation" VALIDATE CONSTRAINT "PilotOperation_brandId_fkey";
--        ALTER TABLE "CrmContact" VALIDATE CONSTRAINT "CrmContact_brandId_fkey";
--        ALTER TABLE "CrmInteraction" VALIDATE CONSTRAINT "CrmInteraction_brandId_fkey";
--        ALTER TABLE "SalesPage" VALIDATE CONSTRAINT "SalesPage_brandId_fkey";
--        ALTER TABLE "AbExperiment" VALIDATE CONSTRAINT "AbExperiment_brandId_fkey";
--        ALTER TABLE "SaleRecord" VALIDATE CONSTRAINT "SaleRecord_brandId_fkey";
--        ALTER TABLE "AutomationRule" VALIDATE CONSTRAINT "AutomationRule_brandId_fkey";
--        ALTER TABLE "AgencyPortalLink" VALIDATE CONSTRAINT "AgencyPortalLink_brandId_fkey";
--        ALTER TABLE "BrandPersonalization" VALIDATE CONSTRAINT "BrandPersonalization_brandId_fkey";
--   Until step 3 runs, pre-existing orphans remain possible; new orphans do not.
--
-- brandId-leading indexes first so cascade deletes do not seq-scan. These
-- are phase 7/8 tables; if a deployment already has large CRM tables,
-- apply in a low-traffic window (index builds here are not CONCURRENTLY,
-- which cannot run inside Prisma's migration transaction).
-- Composite (brandId, organizationId) tenant FKs (audit M1) are out of scope.

-- CreateIndex
CREATE INDEX "PilotOperation_brandId_idx" ON "PilotOperation"("brandId");

-- CreateIndex
CREATE INDEX "CrmContact_brandId_idx" ON "CrmContact"("brandId");

-- CreateIndex
CREATE INDEX "CrmInteraction_brandId_idx" ON "CrmInteraction"("brandId");

-- CreateIndex
CREATE INDEX "SalesPage_brandId_idx" ON "SalesPage"("brandId");

-- CreateIndex
CREATE INDEX "AbExperiment_brandId_idx" ON "AbExperiment"("brandId");

-- CreateIndex
CREATE INDEX "SaleRecord_brandId_idx" ON "SaleRecord"("brandId");

-- CreateIndex
CREATE INDEX "AutomationRule_brandId_idx" ON "AutomationRule"("brandId");

-- CreateIndex
CREATE INDEX "AgencyPortalLink_brandId_idx" ON "AgencyPortalLink"("brandId");

-- CreateIndex
CREATE INDEX "BrandPersonalization_brandId_idx" ON "BrandPersonalization"("brandId");

-- AddForeignKey
-- schema-guard: data-precheck FK added NOT VALID, so existing orphan rows cannot fail the apply; orphans are resolved by operator decision and the constraint validated afterwards (see header)
ALTER TABLE "PilotOperation" ADD CONSTRAINT "PilotOperation_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "AIBrandProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
-- schema-guard: data-precheck FK added NOT VALID, so existing orphan rows cannot fail the apply; orphans are resolved by operator decision and the constraint validated afterwards (see header)
ALTER TABLE "CrmContact" ADD CONSTRAINT "CrmContact_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "AIBrandProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
-- schema-guard: data-precheck FK added NOT VALID, so existing orphan rows cannot fail the apply; orphans are resolved by operator decision and the constraint validated afterwards (see header)
ALTER TABLE "CrmInteraction" ADD CONSTRAINT "CrmInteraction_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "AIBrandProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
-- schema-guard: data-precheck FK added NOT VALID, so existing orphan rows cannot fail the apply; orphans are resolved by operator decision and the constraint validated afterwards (see header)
ALTER TABLE "SalesPage" ADD CONSTRAINT "SalesPage_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "AIBrandProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
-- schema-guard: data-precheck FK added NOT VALID, so existing orphan rows cannot fail the apply; orphans are resolved by operator decision and the constraint validated afterwards (see header)
ALTER TABLE "AbExperiment" ADD CONSTRAINT "AbExperiment_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "AIBrandProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
-- schema-guard: data-precheck FK added NOT VALID, so existing orphan rows cannot fail the apply; orphans are resolved by operator decision and the constraint validated afterwards (see header)
ALTER TABLE "SaleRecord" ADD CONSTRAINT "SaleRecord_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "AIBrandProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
-- schema-guard: data-precheck FK added NOT VALID, so existing orphan rows cannot fail the apply; orphans are resolved by operator decision and the constraint validated afterwards (see header)
ALTER TABLE "AutomationRule" ADD CONSTRAINT "AutomationRule_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "AIBrandProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
-- schema-guard: data-precheck FK added NOT VALID, so existing orphan rows cannot fail the apply; orphans are resolved by operator decision and the constraint validated afterwards (see header)
ALTER TABLE "AgencyPortalLink" ADD CONSTRAINT "AgencyPortalLink_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "AIBrandProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
-- schema-guard: data-precheck FK added NOT VALID, so existing orphan rows cannot fail the apply; orphans are resolved by operator decision and the constraint validated afterwards (see header)
ALTER TABLE "BrandPersonalization" ADD CONSTRAINT "BrandPersonalization_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "AIBrandProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
