-- Audit 2026-12-28, production/pilot H1-H5 recovery (additive only, written
-- not applied): lease token + heartbeat expiry, WAIT_EXPORT deadline and
-- tick dispatch claims for pilot; task lease/attempts and audited operator
-- reset for production. The PilotRun(status, leaseUntil) index is created by
-- 20261229120000_audit_schema_hardening, so it is not repeated here.
ALTER TABLE "PilotOperation" ADD COLUMN "dispatchUntil" TIMESTAMP(3);
ALTER TABLE "PilotRun" ADD COLUMN "leaseToken" TEXT;
ALTER TABLE "PilotRun" ADD COLUMN "waitDeadline" TIMESTAMP(3);
ALTER TABLE "PilotRun" ADD COLUMN "dispatchUntil" TIMESTAMP(3);
ALTER TABLE "ProductionTask" ADD COLUMN "leaseUntil" TIMESTAMP(3);
ALTER TABLE "ProductionTask" ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "ProductionTask" ADD COLUMN "resetById" TEXT;
ALTER TABLE "ProductionTask" ADD COLUMN "resetAt" TIMESTAMP(3);
ALTER TABLE "ProductionTask" ADD COLUMN "resetNote" TEXT;
