-- A paid script has a stable strategy slot before it has a Studio project.
ALTER TABLE "PilotRun" ALTER COLUMN "projectId" DROP NOT NULL;
UPDATE "PilotRun" SET "projectId" = NULL WHERE "strategyKey" = "projectId" AND "projectRevision" = 0;
ALTER TABLE "PilotRun" ADD CONSTRAINT "PilotRun_source_check"
  CHECK ("projectId" IS NOT NULL OR ("strategyKey" IS NOT NULL AND "projectRevision" = 0 AND stage = 'PREPARE')) NOT VALID;
