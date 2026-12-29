-- Organicat audit 2026-12-28, mediums schema M2/M7 (+ P2 ordering indexes,
-- redundant-index drop). Additive; written, NOT applied here.
--
-- 1. Bare-ID foreign keys (M2): provenance/actor references become
--    ON DELETE SET NULL (history survives user/design/post/campaign
--    deletion, the pointer does not dangle); ProductionAsset.fileId is
--    CASCADE (the asset row is a rights claim over that file);
--    PilotRun.projectId is RESTRICT (deleting a project must not erase
--    run/spend history -- audit M4). createdById columns stay scalar on
--    purpose: they are required, so an FK would need Restrict (blocks
--    user erasure) or a nullable contract step -- operator decision,
--    recorded in agents/database.md. ProductionOutput.jobId stays scalar:
--    it is an external video-render job id, there is no job table.
--    All FKs NOT VALID like 20261228230000/20261229120000: pre-existing
--    orphans cannot block migrate deploy and none is deleted here.
--    Follow-up per deployment: resolve orphans, then VALIDATE CONSTRAINT
--    each *_fkey added below.
-- 2. CHECKs (M7, NOT VALID): non-negative revisions/attempts/batch index
--    and Phase 9 coupon/grant counters the app already enforces. Status
--    free-text columns intentionally unchecked: pinning enum values in SQL
--    before they stabilise would break writers on every new state.
-- 3. P2 list-ordering indexes from the audit index table; FK-delete
--    indexes for the new FK columns. Phase tables, builds are not
--    CONCURRENTLY (cannot run in Prisma's migration transaction) -- apply
--    in a low-traffic window if these tables are already large.
-- 4. Drop the prefix-redundant ResearchSource(organizationId, brandId)
--    index (strict prefix of the unique on organizationId/brandId/
--    targetKey). Dropping an index loses no data.

-- CreateIndex
CREATE INDEX "ProductionProject_sourceSlotId_idx" ON "ProductionProject"("sourceSlotId");
CREATE INDEX "ProductionProject_organizationId_brandId_status_updatedAt_idx" ON "ProductionProject"("organizationId", "brandId", "status", "updatedAt");
CREATE INDEX "ProductionOutput_designId_idx" ON "ProductionOutput"("designId");
CREATE INDEX "ProductionOutput_postId_idx" ON "ProductionOutput"("postId");
CREATE INDEX "PilotRun_projectId_idx" ON "PilotRun"("projectId");
CREATE INDEX "PilotRun_outputId_idx" ON "PilotRun"("outputId");
CREATE INDEX "CrmContact_organizationId_brandId_updatedAt_idx" ON "CrmContact"("organizationId", "brandId", "updatedAt");
CREATE INDEX "CrmContact_ownerId_idx" ON "CrmContact"("ownerId");
CREATE INDEX "CrmInteraction_organizationId_brandId_occurredAt_idx" ON "CrmInteraction"("organizationId", "brandId", "occurredAt");
CREATE INDEX "SalesPage_organizationId_brandId_updatedAt_idx" ON "SalesPage"("organizationId", "brandId", "updatedAt");
CREATE INDEX "AbExperiment_organizationId_brandId_updatedAt_idx" ON "AbExperiment"("organizationId", "brandId", "updatedAt");
CREATE INDEX "ResearchStrategySlot_organizationId_brandId_status_plannedAt_idx" ON "ResearchStrategySlot"("organizationId", "brandId", "status", "plannedAt");

-- DropIndex (prefix-redundant, see header)
DROP INDEX "ResearchSource_organizationId_brandId_idx";

-- AddForeignKey
-- schema-guard: data-precheck FK added NOT VALID, orphans resolved by operator decision and validated afterwards (see header)
ALTER TABLE "ProductionProject" ADD CONSTRAINT "ProductionProject_sourceSlotId_fkey" FOREIGN KEY ("sourceSlotId") REFERENCES "ResearchStrategySlot"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;
-- schema-guard: data-precheck FK added NOT VALID, orphans resolved by operator decision and validated afterwards (see header)
ALTER TABLE "ProductionAsset" ADD CONSTRAINT "ProductionAsset_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "File"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
-- schema-guard: data-precheck FK added NOT VALID, orphans resolved by operator decision and validated afterwards (see header)
ALTER TABLE "ProductionOutput" ADD CONSTRAINT "ProductionOutput_designId_fkey" FOREIGN KEY ("designId") REFERENCES "Design"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;
-- schema-guard: data-precheck FK added NOT VALID, orphans resolved by operator decision and validated afterwards (see header)
ALTER TABLE "ProductionOutput" ADD CONSTRAINT "ProductionOutput_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;
-- schema-guard: data-precheck FK added NOT VALID, orphans resolved by operator decision and validated afterwards (see header)
ALTER TABLE "ProductionOutput" ADD CONSTRAINT "ProductionOutput_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;
-- schema-guard: data-precheck FK added NOT VALID, orphans resolved by operator decision and validated afterwards (see header)
ALTER TABLE "ProductionTask" ADD CONSTRAINT "ProductionTask_resetById_fkey" FOREIGN KEY ("resetById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;
-- schema-guard: data-precheck FK added NOT VALID, orphans resolved by operator decision and validated afterwards (see header)
ALTER TABLE "PilotRun" ADD CONSTRAINT "PilotRun_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "ProductionProject"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
-- schema-guard: data-precheck FK added NOT VALID, orphans resolved by operator decision and validated afterwards (see header)
ALTER TABLE "PilotRun" ADD CONSTRAINT "PilotRun_outputId_fkey" FOREIGN KEY ("outputId") REFERENCES "ProductionOutput"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;
-- schema-guard: data-precheck FK added NOT VALID, orphans resolved by operator decision and validated afterwards (see header)
ALTER TABLE "PilotRun" ADD CONSTRAINT "PilotRun_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;
-- schema-guard: data-precheck FK added NOT VALID, orphans resolved by operator decision and validated afterwards (see header)
ALTER TABLE "PilotEvent" ADD CONSTRAINT "PilotEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;
-- schema-guard: data-precheck FK added NOT VALID, orphans resolved by operator decision and validated afterwards (see header)
ALTER TABLE "PilotSpend" ADD CONSTRAINT "PilotSpend_reconciledById_fkey" FOREIGN KEY ("reconciledById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;
-- schema-guard: data-precheck FK added NOT VALID, orphans resolved by operator decision and validated afterwards (see header)
ALTER TABLE "CrmContact" ADD CONSTRAINT "CrmContact_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;
-- schema-guard: data-precheck FK added NOT VALID, orphans resolved by operator decision and validated afterwards (see header)
ALTER TABLE "CrmInteraction" ADD CONSTRAINT "CrmInteraction_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;
-- schema-guard: data-precheck FK added NOT VALID, orphans resolved by operator decision and validated afterwards (see header)
ALTER TABLE "SalesPageEvent" ADD CONSTRAINT "SalesPageEvent_experimentId_fkey" FOREIGN KEY ("experimentId") REFERENCES "AbExperiment"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;
-- schema-guard: data-precheck FK added NOT VALID, orphans resolved by operator decision and validated afterwards (see header)
ALTER TABLE "SalesPageEvent" ADD CONSTRAINT "SalesPageEvent_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "CrmContact"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;

-- CheckConstraints (NOT VALID; validate after checking for violating rows)
ALTER TABLE "ProductionProject" ADD CONSTRAINT "ProductionProject_batchIndex_nonnegative" CHECK ("batchIndex" >= 0) NOT VALID;
ALTER TABLE "ProductionProject" ADD CONSTRAINT "ProductionProject_revision_positive" CHECK ("revision" >= 1) NOT VALID;
ALTER TABLE "ProductionOutput" ADD CONSTRAINT "ProductionOutput_projectRevision_nonnegative" CHECK ("projectRevision" >= 0) NOT VALID;
ALTER TABLE "ProductionTask" ADD CONSTRAINT "ProductionTask_attempts_nonnegative" CHECK ("attempts" >= 0) NOT VALID;
ALTER TABLE "PilotRun" ADD CONSTRAINT "PilotRun_projectRevision_nonnegative" CHECK ("projectRevision" >= 0) NOT VALID;
ALTER TABLE "PilotRun" ADD CONSTRAINT "PilotRun_operationRevision_nonnegative" CHECK ("operationRevision" >= 0) NOT VALID;
ALTER TABLE "PilotRun" ADD CONSTRAINT "PilotRun_attempts_nonnegative" CHECK ("attempts" >= 0) NOT VALID;
ALTER TABLE "CrmContact" ADD CONSTRAINT "CrmContact_revision_positive" CHECK ("revision" >= 1) NOT VALID;
ALTER TABLE "SalesPage" ADD CONSTRAINT "SalesPage_revision_positive" CHECK ("revision" >= 1) NOT VALID;
ALTER TABLE "AbExperiment" ADD CONSTRAINT "AbExperiment_revision_positive" CHECK ("revision" >= 1) NOT VALID;
ALTER TABLE "AutomationRule" ADD CONSTRAINT "AutomationRule_revision_positive" CHECK ("revision" >= 1) NOT VALID;
ALTER TABLE "AdminCoupon" ADD CONSTRAINT "AdminCoupon_value_nonnegative" CHECK ("value" >= 0) NOT VALID;
ALTER TABLE "AdminCoupon" ADD CONSTRAINT "AdminCoupon_redeemedCount_nonnegative" CHECK ("redeemedCount" >= 0) NOT VALID;
ALTER TABLE "AdminCoupon" ADD CONSTRAINT "AdminCoupon_maxRedemptions_nonnegative" CHECK ("maxRedemptions" IS NULL OR "maxRedemptions" >= 0) NOT VALID;
ALTER TABLE "AdminCouponRedemption" ADD CONSTRAINT "AdminCouponRedemption_priceCents_nonnegative" CHECK ("priceCents" >= 0) NOT VALID;
