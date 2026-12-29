-- schema-guard: data-precheck slot includes operationId and was unique with projectRevision zero, other rows are NULL
CREATE UNIQUE INDEX CONCURRENTLY "PilotRun_strategyKey_key" ON "PilotRun"("strategyKey");
