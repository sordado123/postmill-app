-- Keep the original generation slot even after projectId becomes a Studio ID.
ALTER TABLE "PilotRun" ADD COLUMN "strategyKey" TEXT;
UPDATE "PilotRun" SET "strategyKey" = "projectId" WHERE "projectId" LIKE 'strategy:%' AND "projectRevision" = 0;
