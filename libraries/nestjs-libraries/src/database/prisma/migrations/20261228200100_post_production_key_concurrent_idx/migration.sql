-- The applied F6 migration owns the global index. Build the per-org
-- replacement before removing it to keep all concurrent writers protected.
-- schema-guard: data-precheck Post_productionKey_key already enforces global uniqueness for every non-null key
CREATE UNIQUE INDEX CONCURRENTLY "Post_organizationId_productionKey_key" ON "Post"("organizationId", "productionKey");
