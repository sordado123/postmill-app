-- Organicat audit 2026-12-28, LOW findings front B (channels/strategy B3/B6,
-- production/pilot L2). Additive; written, NOT applied here.
--
-- 1. CalendarShare.tokenHash (B3): SHA-256 lookup key for the public link.
--    New/rotated rows store the link AES-GCM-encrypted in `token` (owner
--    re-display) plus this hash; legacy plaintext rows keep resolving via
--    `token` and are upgraded on the next save/rotation. Nullable so
--    existing rows need no backfill before deploy.
-- 2. Indexes (B6/L2): operations overview, channel health, public-calendar
--    campaign/brand windows, research workspace ordering, pilot learning
--    scan, and retention-ready ordering for events/tasks. Builds are not
--    CONCURRENTLY (cannot run in Prisma's migration transaction) -- apply
--    in a low-traffic window if Post is already large.

-- AlterTable
ALTER TABLE "CalendarShare" ADD COLUMN "tokenHash" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "CalendarShare_tokenHash_key" ON "CalendarShare"("tokenHash");
CREATE INDEX "Post_organizationId_publishOutcome_updatedAt_idx" ON "Post"("organizationId", "publishOutcome", "updatedAt");
CREATE INDEX "Post_integrationId_state_updatedAt_idx" ON "Post"("integrationId", "state", "updatedAt");
CREATE INDEX "Post_organizationId_campaignId_publishDate_idx" ON "Post"("organizationId", "campaignId", "publishDate");
CREATE INDEX "Post_organizationId_brandId_publishDate_idx" ON "Post"("organizationId", "brandId", "publishDate");
CREATE INDEX "ResearchIdea_organizationId_brandId_updatedAt_idx" ON "ResearchIdea"("organizationId", "brandId", "updatedAt");
CREATE INDEX "PilotRun_status_createdAt_idx" ON "PilotRun"("status", "createdAt");
CREATE INDEX "PilotEvent_createdAt_idx" ON "PilotEvent"("createdAt");
CREATE INDEX "ProductionTask_status_updatedAt_idx" ON "ProductionTask"("status", "updatedAt");
