-- Organicat audit 2026-12-28, commerce/agency LOW items (L1/L3/L4).
-- Additive; written, NOT applied here.
--
-- 1. AgencyPortalLink.lastUsedAt (L1): audit stamp for capability-link use,
--    so a leaked portal link's activity is visible to the agency.
-- 2. SalesPage slug uniqueness moves from org-wide to per-brand (L3): two
--    agency clients may reuse the same slug; the public path carries the
--    page id. The new unique is strictly weaker than the old one (existing
--    rows cannot violate it), so no data cleanup is needed. Dropping the
--    old unique index loses no data.
-- 3. CHECK constraints (L4, NOT VALID like 20261229120000/20261229161000)
--    pinning the enum-like status strings the app already enforces, so a
--    future writer bug cannot persist a cross-state row silently.
--    SaleRecord.amountCents stays unchecked (refund lines may be negative
--    by design, see 20261229120000) and createdById stays scalar (required
--    column; an FK would block user erasure, see 20261229161000).
-- Follow-up per deployment: check for violating rows, then
--   ALTER TABLE "<table>" VALIDATE CONSTRAINT "<constraint>";
-- for each CHECK below.

-- AlterTable
ALTER TABLE "AgencyPortalLink" ADD COLUMN "lastUsedAt" TIMESTAMP(3);

-- DropIndex (org-wide slug unique, replaced by the per-brand unique below)
DROP INDEX "SalesPage_organizationId_slug_key";

-- CreateIndex
CREATE UNIQUE INDEX "SalesPage_organizationId_brandId_slug_key" ON "SalesPage"("organizationId", "brandId", "slug");

-- CheckConstraints (NOT VALID; validate after checking for violating rows)
ALTER TABLE "CrmContact" ADD CONSTRAINT "CrmContact_stage_check" CHECK ("stage" IN ('NOVO', 'QUALIFICADO', 'PROPOSTA', 'CLIENTE', 'POS_VENDA', 'PERDIDO')) NOT VALID;
ALTER TABLE "CrmContact" ADD CONSTRAINT "CrmContact_consentStatus_check" CHECK ("consentStatus" IN ('UNKNOWN', 'GRANTED', 'REVOKED')) NOT VALID;
ALTER TABLE "CrmInteraction" ADD CONSTRAINT "CrmInteraction_intent_check" CHECK ("intent" IN ('COMPRA', 'PRECO', 'SUPORTE', 'RECLAMACAO', 'AGENDAMENTO', 'ELOGIO', 'SPAM', 'OUTRO')) NOT VALID;
ALTER TABLE "CrmInteraction" ADD CONSTRAINT "CrmInteraction_route_check" CHECK ("route" IN ('HUMAN', 'SALES', 'IGNORE', 'INBOX')) NOT VALID;
ALTER TABLE "CrmInteraction" ADD CONSTRAINT "CrmInteraction_status_check" CHECK ("status" IN ('OPEN', 'DONE', 'IGNORED')) NOT VALID;
ALTER TABLE "SalesPage" ADD CONSTRAINT "SalesPage_status_check" CHECK ("status" IN ('DRAFT', 'PUBLISHED', 'ARCHIVED')) NOT VALID;
ALTER TABLE "SalesPageEvent" ADD CONSTRAINT "SalesPageEvent_kind_check" CHECK ("kind" IN ('VIEW', 'CLICK', 'SUBMIT', 'CONVERSION')) NOT VALID;
ALTER TABLE "AbExperiment" ADD CONSTRAINT "AbExperiment_status_check" CHECK ("status" IN ('DRAFT', 'RUNNING', 'PAUSED', 'DONE')) NOT VALID;
ALTER TABLE "SaleRecord" ADD CONSTRAINT "SaleRecord_status_check" CHECK ("status" IN ('PAID', 'PENDING', 'REFUNDED')) NOT VALID;
ALTER TABLE "AutomationRule" ADD CONSTRAINT "AutomationRule_priority_range" CHECK ("priority" >= 1 AND "priority" <= 1000) NOT VALID;
