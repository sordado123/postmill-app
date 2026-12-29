-- Organicat Phase 7: additive autopilot policies, operations, runs, audit events and spend reservations.

-- CreateTable
CREATE TABLE "PilotPolicy" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "scopeKey" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PilotPolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PilotOperation" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "activeTest" TEXT,
    "simulatedHash" TEXT,
    "nextAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PilotOperation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PilotRun" (
    "id" TEXT NOT NULL,
    "operationId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "projectRevision" INTEGER NOT NULL,
    "operationRevision" INTEGER NOT NULL,
    "scheduledAt" TIMESTAMP(3) NOT NULL,
    "origin" TEXT NOT NULL,
    "config" JSONB NOT NULL DEFAULT '{}',
    "stage" TEXT NOT NULL DEFAULT 'PREPARE',
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "outputId" TEXT,
    "fingerprint" TEXT,
    "quality" JSONB,
    "approvedFingerprint" TEXT,
    "approvedById" TEXT,
    "postIds" JSONB NOT NULL DEFAULT '[]',
    "postProofs" JSONB NOT NULL DEFAULT '{}',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "leaseUntil" TIMESTAMP(3),
    "nextAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "learning" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "PilotRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PilotEvent" (
    "id" TEXT NOT NULL,
    "operationId" TEXT NOT NULL,
    "runId" TEXT,
    "actorId" TEXT,
    "code" TEXT NOT NULL,
    "detail" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PilotEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PilotSpend" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "scopeKeys" TEXT[],
    "tariff" JSONB NOT NULL,
    "result" JSONB,
    "reservedCents" INTEGER NOT NULL,
    "actualCents" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'RESERVED',
    "receipt" TEXT,
    "note" TEXT,
    "reconciledById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "settledAt" TIMESTAMP(3),

    CONSTRAINT "PilotSpend_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PilotPolicy_organizationId_scopeKey_key" ON "PilotPolicy"("organizationId", "scopeKey");

-- CreateIndex
CREATE INDEX "PilotOperation_organizationId_brandId_idx" ON "PilotOperation"("organizationId", "brandId");

-- CreateIndex
CREATE INDEX "PilotOperation_enabled_nextAt_idx" ON "PilotOperation"("enabled", "nextAt");

-- CreateIndex
CREATE INDEX "PilotRun_status_nextAt_idx" ON "PilotRun"("status", "nextAt");

-- CreateIndex
CREATE UNIQUE INDEX "PilotRun_operationId_projectId_projectRevision_key" ON "PilotRun"("operationId", "projectId", "projectRevision");

-- CreateIndex
CREATE INDEX "PilotEvent_operationId_createdAt_idx" ON "PilotEvent"("operationId", "createdAt");

-- CreateIndex
CREATE INDEX "PilotSpend_organizationId_status_createdAt_idx" ON "PilotSpend"("organizationId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PilotSpend_runId_key_key" ON "PilotSpend"("runId", "key");

-- AddForeignKey
ALTER TABLE "PilotPolicy" ADD CONSTRAINT "PilotPolicy_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PilotOperation" ADD CONSTRAINT "PilotOperation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PilotRun" ADD CONSTRAINT "PilotRun_operationId_fkey" FOREIGN KEY ("operationId") REFERENCES "PilotOperation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PilotEvent" ADD CONSTRAINT "PilotEvent_operationId_fkey" FOREIGN KEY ("operationId") REFERENCES "PilotOperation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PilotEvent" ADD CONSTRAINT "PilotEvent_runId_fkey" FOREIGN KEY ("runId") REFERENCES "PilotRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PilotSpend" ADD CONSTRAINT "PilotSpend_runId_fkey" FOREIGN KEY ("runId") REFERENCES "PilotRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

