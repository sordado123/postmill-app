-- Organicat Phase 8: additive CRM, interactions, sales pages/events, A/B
-- experiments, sale records, automation rules, agency portal links and brand
-- personalization. No existing table is altered.

CREATE TABLE "CrmContact" (
    "id" TEXT NOT NULL, "organizationId" TEXT NOT NULL, "brandId" TEXT NOT NULL,
    "identityKey" TEXT, "name" TEXT NOT NULL, "email" TEXT, "phone" TEXT, "handle" TEXT,
    "origin" TEXT NOT NULL DEFAULT 'MANUAL', "consentStatus" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "consentAt" TIMESTAMP(3), "ownerId" TEXT, "stage" TEXT NOT NULL DEFAULT 'NOVO',
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[], "data" JSONB NOT NULL DEFAULT '{}',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CrmContact_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "CrmInteraction" (
    "id" TEXT NOT NULL, "organizationId" TEXT NOT NULL, "brandId" TEXT NOT NULL,
    "contactId" TEXT, "source" TEXT NOT NULL, "externalId" TEXT, "author" TEXT,
    "content" TEXT NOT NULL, "intent" TEXT NOT NULL DEFAULT 'OUTRO',
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 0, "route" TEXT NOT NULL DEFAULT 'INBOX',
    "status" TEXT NOT NULL DEFAULT 'OPEN', "permitted" BOOLEAN NOT NULL DEFAULT false,
    "campaignId" TEXT, "data" JSONB NOT NULL DEFAULT '{}',
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CrmInteraction_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "SalesPage" (
    "id" TEXT NOT NULL, "organizationId" TEXT NOT NULL, "brandId" TEXT NOT NULL,
    "slug" TEXT NOT NULL, "title" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "data" JSONB NOT NULL DEFAULT '{}', "revision" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SalesPage_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "SalesPageEvent" (
    "id" TEXT NOT NULL, "organizationId" TEXT NOT NULL, "pageId" TEXT NOT NULL,
    "kind" TEXT NOT NULL, "variant" TEXT, "experimentId" TEXT, "contactId" TEXT,
    "trackingConsent" BOOLEAN NOT NULL DEFAULT false,
    "utm" JSONB NOT NULL DEFAULT '{}', "data" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SalesPageEvent_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "AbExperiment" (
    "id" TEXT NOT NULL, "organizationId" TEXT NOT NULL, "brandId" TEXT NOT NULL,
    "pageId" TEXT, "name" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "data" JSONB NOT NULL DEFAULT '{}', "revision" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AbExperiment_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "SaleRecord" (
    "id" TEXT NOT NULL, "organizationId" TEXT NOT NULL, "brandId" TEXT NOT NULL,
    "source" TEXT NOT NULL, "externalId" TEXT NOT NULL, "contactId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PAID', "amountCents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'BRL', "utm" JSONB NOT NULL DEFAULT '{}',
    "data" JSONB NOT NULL DEFAULT '{}',
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SaleRecord_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "AutomationRule" (
    "id" TEXT NOT NULL, "organizationId" TEXT NOT NULL, "brandId" TEXT NOT NULL,
    "name" TEXT NOT NULL, "priority" INTEGER NOT NULL DEFAULT 100,
    "enabled" BOOLEAN NOT NULL DEFAULT false, "data" JSONB NOT NULL DEFAULT '{}',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AutomationRule_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "AgencyPortalLink" (
    "id" TEXT NOT NULL, "organizationId" TEXT NOT NULL, "brandId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL, "label" TEXT NOT NULL, "createdById" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL, "revokedAt" TIMESTAMP(3),
    "data" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AgencyPortalLink_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "BrandPersonalization" (
    "id" TEXT NOT NULL, "organizationId" TEXT NOT NULL, "brandId" TEXT NOT NULL,
    "data" JSONB NOT NULL DEFAULT '{}', "revision" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "BrandPersonalization_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CrmContact_organizationId_brandId_identityKey_key" ON "CrmContact"("organizationId", "brandId", "identityKey");
CREATE INDEX "CrmContact_organizationId_brandId_stage_idx" ON "CrmContact"("organizationId", "brandId", "stage");
CREATE UNIQUE INDEX "CrmInteraction_organizationId_source_externalId_key" ON "CrmInteraction"("organizationId", "source", "externalId");
CREATE INDEX "CrmInteraction_organizationId_brandId_status_occurredAt_idx" ON "CrmInteraction"("organizationId", "brandId", "status", "occurredAt");
CREATE UNIQUE INDEX "SalesPage_organizationId_slug_key" ON "SalesPage"("organizationId", "slug");
CREATE INDEX "SalesPage_organizationId_brandId_idx" ON "SalesPage"("organizationId", "brandId");
CREATE INDEX "SalesPageEvent_organizationId_pageId_kind_createdAt_idx" ON "SalesPageEvent"("organizationId", "pageId", "kind", "createdAt");
CREATE INDEX "SalesPageEvent_experimentId_variant_idx" ON "SalesPageEvent"("experimentId", "variant");
CREATE INDEX "AbExperiment_organizationId_brandId_status_idx" ON "AbExperiment"("organizationId", "brandId", "status");
CREATE UNIQUE INDEX "SaleRecord_organizationId_source_externalId_key" ON "SaleRecord"("organizationId", "source", "externalId");
CREATE INDEX "SaleRecord_organizationId_brandId_occurredAt_idx" ON "SaleRecord"("organizationId", "brandId", "occurredAt");
CREATE INDEX "AutomationRule_organizationId_brandId_enabled_priority_idx" ON "AutomationRule"("organizationId", "brandId", "enabled", "priority");
CREATE UNIQUE INDEX "AgencyPortalLink_tokenHash_key" ON "AgencyPortalLink"("tokenHash");
CREATE INDEX "AgencyPortalLink_organizationId_brandId_idx" ON "AgencyPortalLink"("organizationId", "brandId");
CREATE UNIQUE INDEX "BrandPersonalization_organizationId_brandId_key" ON "BrandPersonalization"("organizationId", "brandId");

ALTER TABLE "CrmContact" ADD CONSTRAINT "CrmContact_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CrmInteraction" ADD CONSTRAINT "CrmInteraction_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CrmInteraction" ADD CONSTRAINT "CrmInteraction_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "CrmContact"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "SalesPage" ADD CONSTRAINT "SalesPage_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SalesPageEvent" ADD CONSTRAINT "SalesPageEvent_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SalesPageEvent" ADD CONSTRAINT "SalesPageEvent_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "SalesPage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AbExperiment" ADD CONSTRAINT "AbExperiment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AbExperiment" ADD CONSTRAINT "AbExperiment_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "SalesPage"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "SaleRecord" ADD CONSTRAINT "SaleRecord_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SaleRecord" ADD CONSTRAINT "SaleRecord_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "CrmContact"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AutomationRule" ADD CONSTRAINT "AutomationRule_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AgencyPortalLink" ADD CONSTRAINT "AgencyPortalLink_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BrandPersonalization" ADD CONSTRAINT "BrandPersonalization_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
