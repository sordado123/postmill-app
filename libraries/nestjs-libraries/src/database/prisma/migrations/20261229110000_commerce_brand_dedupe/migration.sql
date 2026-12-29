-- Commerce H5 (audit 2026-12-28): sale/interaction dedupe must be per brand.
-- The old unique keys (organizationId, source, externalId) made two brands
-- of the same agency importing from the same source (e.g. "manual") with
-- overlapping order/comment ids silently lose the second brand's rows as
-- "duplicates". Adding brandId only relaxes the constraint, so existing
-- rows can never collide under the new key; no backfill is needed.
-- Written, not applied (apply with `prisma migrate deploy` where the
-- commerce_agency migration has run).
CREATE UNIQUE INDEX "CrmInteraction_organizationId_brandId_source_externalId_key"
  ON "CrmInteraction"("organizationId", "brandId", "source", "externalId");
CREATE UNIQUE INDEX "SaleRecord_organizationId_brandId_source_externalId_key"
  ON "SaleRecord"("organizationId", "brandId", "source", "externalId");

DROP INDEX "CrmInteraction_organizationId_source_externalId_key";
DROP INDEX "SaleRecord_organizationId_source_externalId_key";
