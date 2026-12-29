-- Organicat Phase 6: additive production studio and durable calendar draft key.

ALTER TABLE "Post" ADD COLUMN     "productionKey" TEXT;

CREATE TABLE "ProductionRecipe" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductionRecipe_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ProductionProject" (
    "sourceSlotId" TEXT,
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "batchKey" TEXT NOT NULL,
    "batchIndex" INTEGER NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductionProject_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ProductionAsset" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "fileId" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductionAsset_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ProductionOutput" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "projectRevision" INTEGER NOT NULL,
    "format" TEXT NOT NULL,
    "designId" TEXT,
    "approvedHash" TEXT,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "jobId" TEXT,
    "renderHash" TEXT,
    "artifactIds" JSONB NOT NULL DEFAULT '[]',
    "postId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductionOutput_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ProductionTask" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RUNNING',
    "result" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductionTask_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ProductionRecipe_organizationId_brandId_idx" ON "ProductionRecipe"("organizationId", "brandId");

CREATE INDEX "ProductionProject_organizationId_brandId_updatedAt_idx" ON "ProductionProject"("organizationId", "brandId", "updatedAt");

CREATE UNIQUE INDEX "ProductionProject_organizationId_brandId_batchKey_batchInde_key" ON "ProductionProject"("organizationId", "brandId", "batchKey", "batchIndex");

CREATE UNIQUE INDEX "ProductionAsset_organizationId_brandId_fileId_key" ON "ProductionAsset"("organizationId", "brandId", "fileId");

CREATE UNIQUE INDEX "ProductionOutput_projectId_projectRevision_format_key" ON "ProductionOutput"("projectId", "projectRevision", "format");

CREATE UNIQUE INDEX "ProductionTask_projectId_key_key" ON "ProductionTask"("projectId", "key");

-- Post_productionKey_key is deliberately NOT created here: a plain
-- CREATE UNIQUE INDEX on Post (one of the largest tables) inside this
-- multi-statement migration's transaction would block writes for the whole
-- build (audit 2026-12-28 schema-infra M3). It is created by the next
-- migration, 20261228200100_post_production_key_concurrent_idx, as a
-- single-statement CREATE UNIQUE INDEX CONCURRENTLY, following
-- 20261207210001_post_integration_release_concurrent_idx. productionKey is
-- added nullable above without backfill, so existing rows are NULL and
-- PostgreSQL UNIQUE permits multiple NULL values when the index builds.

ALTER TABLE "ProductionRecipe" ADD CONSTRAINT "ProductionRecipe_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ProductionRecipe" ADD CONSTRAINT "ProductionRecipe_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "AIBrandProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ProductionProject" ADD CONSTRAINT "ProductionProject_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ProductionProject" ADD CONSTRAINT "ProductionProject_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "AIBrandProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ProductionAsset" ADD CONSTRAINT "ProductionAsset_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ProductionAsset" ADD CONSTRAINT "ProductionAsset_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "AIBrandProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ProductionOutput" ADD CONSTRAINT "ProductionOutput_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "ProductionProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ProductionTask" ADD CONSTRAINT "ProductionTask_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "ProductionProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;
