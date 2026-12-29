-- Additive research and strategy tables only. Preserve unrelated live objects.
CREATE TABLE "ResearchSource" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "url" TEXT,
    "targetKey" TEXT NOT NULL,
    "rights" TEXT NOT NULL DEFAULT 'UNVERIFIED',
    "permissionNote" TEXT NOT NULL DEFAULT '',
    "authorized" BOOLEAN NOT NULL DEFAULT false,
    "permissionExpiresAt" TIMESTAMP(3),
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "feeCents" INTEGER,
    "costNote" TEXT NOT NULL DEFAULT '',
    "revision" INTEGER NOT NULL DEFAULT 0,
    "lastCollectedAt" TIMESTAMP(3),
    "lastErrorCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ResearchSource_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ResearchObservation" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "url" TEXT,
    "author" TEXT NOT NULL DEFAULT '',
    "topic" TEXT NOT NULL DEFAULT '',
    "format" TEXT NOT NULL,
    "evidenceText" TEXT NOT NULL DEFAULT '',
    "publishedAt" TIMESTAMP(3),
    "measuredAt" TIMESTAMP(3) NOT NULL,
    "windowHours" INTEGER NOT NULL DEFAULT 0,
    "views" DOUBLE PRECISION,
    "durationSeconds" DOUBLE PRECISION,
    "measurementReliable" BOOLEAN NOT NULL DEFAULT false,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ResearchObservation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ResearchIdea" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "hook" TEXT NOT NULL,
    "angle" TEXT NOT NULL,
    "pillar" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "observationIds" JSONB NOT NULL DEFAULT '[]',
    "analysis" JSONB NOT NULL DEFAULT '{}',
    "status" TEXT NOT NULL DEFAULT 'CANDIDATE',
    "revision" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ResearchIdea_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ResearchStrategy" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "settings" JSONB NOT NULL DEFAULT '{}',
    "revision" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ResearchStrategy_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ResearchStrategySlot" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "strategyId" TEXT NOT NULL,
    "localDate" TEXT NOT NULL,
    "plannedAt" TIMESTAMP(3) NOT NULL,
    "title" TEXT NOT NULL,
    "hypothesis" TEXT NOT NULL,
    "contextRevision" TEXT,
    "pillar" TEXT NOT NULL,
    "goal" TEXT NOT NULL,
    "observationIds" JSONB NOT NULL DEFAULT '[]',
    "estimatedCostCents" INTEGER,
    "costStatus" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "campaignId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PLANNED',
    "origin" TEXT NOT NULL DEFAULT 'AUTO',
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ResearchStrategySlot_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ResearchSource_organizationId_brandId_idx" ON "ResearchSource"("organizationId", "brandId");

CREATE UNIQUE INDEX "ResearchSource_organizationId_brandId_targetKey_key" ON "ResearchSource"("organizationId", "brandId", "targetKey");

CREATE INDEX "ResearchObservation_organizationId_brandId_measuredAt_idx" ON "ResearchObservation"("organizationId", "brandId", "measuredAt");

CREATE UNIQUE INDEX "ResearchObservation_sourceId_externalId_windowHours_measure_key" ON "ResearchObservation"("sourceId", "externalId", "windowHours", "measuredAt");

CREATE INDEX "ResearchIdea_organizationId_brandId_status_idx" ON "ResearchIdea"("organizationId", "brandId", "status");

CREATE UNIQUE INDEX "ResearchIdea_organizationId_brandId_fingerprint_key" ON "ResearchIdea"("organizationId", "brandId", "fingerprint");

CREATE UNIQUE INDEX "ResearchStrategy_organizationId_brandId_key" ON "ResearchStrategy"("organizationId", "brandId");

CREATE INDEX "ResearchStrategySlot_organizationId_brandId_plannedAt_idx" ON "ResearchStrategySlot"("organizationId", "brandId", "plannedAt");

CREATE UNIQUE INDEX "ResearchStrategySlot_strategyId_localDate_key" ON "ResearchStrategySlot"("strategyId", "localDate");

ALTER TABLE "ResearchSource" ADD CONSTRAINT "ResearchSource_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ResearchSource" ADD CONSTRAINT "ResearchSource_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "AIBrandProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ResearchObservation" ADD CONSTRAINT "ResearchObservation_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "ResearchSource"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ResearchObservation" ADD CONSTRAINT "ResearchObservation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ResearchObservation" ADD CONSTRAINT "ResearchObservation_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "AIBrandProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ResearchIdea" ADD CONSTRAINT "ResearchIdea_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ResearchIdea" ADD CONSTRAINT "ResearchIdea_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "AIBrandProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ResearchStrategy" ADD CONSTRAINT "ResearchStrategy_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ResearchStrategy" ADD CONSTRAINT "ResearchStrategy_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "AIBrandProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ResearchStrategySlot" ADD CONSTRAINT "ResearchStrategySlot_strategyId_fkey" FOREIGN KEY ("strategyId") REFERENCES "ResearchStrategy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ResearchStrategySlot" ADD CONSTRAINT "ResearchStrategySlot_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ResearchStrategySlot" ADD CONSTRAINT "ResearchStrategySlot_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "AIBrandProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ResearchStrategySlot" ADD CONSTRAINT "ResearchStrategySlot_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;
