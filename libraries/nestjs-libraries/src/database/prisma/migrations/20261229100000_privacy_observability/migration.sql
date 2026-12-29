-- Organicat Phase 9 slice B (F9-03 privacy + F9-06 observability): additive
-- consent history, erasure tombstones (hash only, no FK, no personal data)
-- and alert state. No existing table is altered except the new FK from the
-- new ConsentRecord table to User.

CREATE TABLE "ConsentRecord" (
    "id" TEXT NOT NULL, "userId" TEXT NOT NULL, "organizationId" TEXT,
    "purpose" TEXT NOT NULL, "documentVersion" TEXT NOT NULL,
    "status" TEXT NOT NULL, "source" TEXT NOT NULL DEFAULT 'app',
    "ipHash" TEXT, "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ConsentRecord_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "ErasureTombstone" (
    "id" TEXT NOT NULL, "subjectType" TEXT NOT NULL, "subjectHash" TEXT NOT NULL,
    "scope" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'PENDING',
    "retentions" JSONB NOT NULL DEFAULT '[]',
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3), "reappliedAt" TIMESTAMP(3),
    CONSTRAINT "ErasureTombstone_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "ObservabilityAlert" (
    "id" TEXT NOT NULL, "dedupeKey" TEXT NOT NULL, "severity" TEXT NOT NULL,
    "event" TEXT NOT NULL, "message" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'FIRING', "correlationId" TEXT,
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastNotifiedAt" TIMESTAMP(3), "resolvedAt" TIMESTAMP(3),
    CONSTRAINT "ObservabilityAlert_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ConsentRecord_userId_purpose_createdAt_idx" ON "ConsentRecord"("userId", "purpose", "createdAt");
CREATE INDEX "ConsentRecord_organizationId_idx" ON "ConsentRecord"("organizationId");
CREATE UNIQUE INDEX "ErasureTombstone_subjectHash_key" ON "ErasureTombstone"("subjectHash");
CREATE INDEX "ErasureTombstone_status_requestedAt_idx" ON "ErasureTombstone"("status", "requestedAt");
CREATE UNIQUE INDEX "ObservabilityAlert_dedupeKey_key" ON "ObservabilityAlert"("dedupeKey");
CREATE INDEX "ObservabilityAlert_status_lastSeenAt_idx" ON "ObservabilityAlert"("status", "lastSeenAt");
ALTER TABLE "ConsentRecord" ADD CONSTRAINT "ConsentRecord_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
