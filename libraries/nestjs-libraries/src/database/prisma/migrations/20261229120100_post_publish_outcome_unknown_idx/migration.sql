-- CreateIndex
-- Additive partial index for the unknown-outcome reconciliation sweep
-- (audit 2026-12-28 schema-infra index table P2). Single statement with
-- CONCURRENTLY, following 20261207120001_post_paused_at_concurrent_idx:
-- Post is one of the largest tables and Prisma wraps multi-statement
-- migrations in a transaction, where CONCURRENTLY cannot run. Partial
-- indexes are not representable in schema.prisma; migrate diff ignores
-- them (agents/database.md). Schedule in a low-traffic window.
CREATE INDEX CONCURRENTLY IF NOT EXISTS "Post_publishOutcome_unknown_idx" ON "Post"("publishOutcome") WHERE "publishOutcome" = 'unknown';
