-- Toggle org do link rastreável automático (default LIGADO) + analytics DB:
-- dimensões desnormalizadas no clique, índices de agregação e rollup diário.
ALTER TABLE "Organization" ADD COLUMN "trackedLinkAuto" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "TrackedLinkClick"
  ADD COLUMN "channel" TEXT, ADD COLUMN "postId" TEXT,
  ADD COLUMN "integrationId" TEXT, ADD COLUMN "variantKey" TEXT,
  ADD COLUMN "productId" TEXT, ADD COLUMN "brandId" TEXT;

-- Backfill a partir do link (fonte das dimensões no clique).
UPDATE "TrackedLinkClick" c SET
  "channel" = l."channel", "postId" = l."postId",
  "integrationId" = l."integrationId", "variantKey" = l."variantKey",
  "productId" = l."productId", "brandId" = l."brandId"
FROM "TrackedLink" l WHERE l."id" = c."trackedLinkId";

CREATE INDEX "TrackedLink_organizationId_channel_createdAt_idx" ON "TrackedLink"("organizationId","channel","createdAt");
CREATE INDEX "TrackedLink_organizationId_integrationId_idx" ON "TrackedLink"("organizationId","integrationId");
-- Dedupe defensivo antes do único: mantém o link automático mais antigo por
-- (org,post,canal,destino,variante), move cliques e soma contadores.
WITH ranked AS (
  SELECT "id", FIRST_VALUE("id") OVER w AS keep_id,
         ROW_NUMBER() OVER w AS rn
  FROM "TrackedLink" WHERE "postId" IS NOT NULL
  WINDOW w AS (PARTITION BY "organizationId","postId","channel","targetUrl",COALESCE("variantKey",'')
               ORDER BY "createdAt","id")
), dup AS (SELECT "id", keep_id FROM ranked WHERE rn > 1)
UPDATE "TrackedLinkClick" c SET "trackedLinkId" = d.keep_id
FROM dup d WHERE c."trackedLinkId" = d."id";
WITH ranked AS (
  SELECT "id", "clickCount", FIRST_VALUE("id") OVER w AS keep_id,
         ROW_NUMBER() OVER w AS rn
  FROM "TrackedLink" WHERE "postId" IS NOT NULL
  WINDOW w AS (PARTITION BY "organizationId","postId","channel","targetUrl",COALESCE("variantKey",'')
               ORDER BY "createdAt","id")
), dup AS (SELECT keep_id, SUM("clickCount") AS extra FROM ranked WHERE rn > 1 GROUP BY keep_id)
UPDATE "TrackedLink" l SET "clickCount" = l."clickCount" + d.extra
FROM dup d WHERE l."id" = d.keep_id;
WITH ranked AS (
  SELECT "id", ROW_NUMBER() OVER w AS rn FROM "TrackedLink" WHERE "postId" IS NOT NULL
  WINDOW w AS (PARTITION BY "organizationId","postId","channel","targetUrl",COALESCE("variantKey",'')
               ORDER BY "createdAt","id")
)
DELETE FROM "TrackedLink" WHERE "id" IN (SELECT "id" FROM ranked WHERE rn > 1);

-- Idempotência dura do createForPost (republish/retry/concorrência).
CREATE UNIQUE INDEX "TrackedLink_auto_post_unique" ON "TrackedLink"("organizationId","postId","channel","targetUrl",(COALESCE("variantKey",''))) WHERE "postId" IS NOT NULL;

CREATE INDEX "TrackedLinkClick_organizationId_clickedAt_isBot_idx" ON "TrackedLinkClick"("organizationId","clickedAt","isBot");
CREATE INDEX "TrackedLinkClick_organizationId_channel_clickedAt_idx" ON "TrackedLinkClick"("organizationId","channel","clickedAt");
CREATE INDEX "TrackedLinkClick_organizationId_postId_clickedAt_idx" ON "TrackedLinkClick"("organizationId","postId","clickedAt");
CREATE INDEX "TrackedLinkClick_organizationId_variantKey_clickedAt_idx" ON "TrackedLinkClick"("organizationId","variantKey","clickedAt");
CREATE INDEX "TrackedLinkClick_organizationId_productId_clickedAt_idx" ON "TrackedLinkClick"("organizationId","productId","clickedAt");
CREATE INDEX "TrackedLinkClick_trackedLinkId_clickedAt_isBot_idx" ON "TrackedLinkClick"("trackedLinkId","clickedAt","isBot");

CREATE TABLE "TrackedLinkClickDaily" (
  "id" TEXT NOT NULL, "organizationId" TEXT NOT NULL, "day" DATE NOT NULL,
  "trackedLinkId" TEXT NOT NULL, "channel" TEXT NOT NULL DEFAULT '',
  "postId" TEXT NOT NULL DEFAULT '', "variantKey" TEXT NOT NULL DEFAULT '',
  "productId" TEXT NOT NULL DEFAULT '', "clicks" INTEGER NOT NULL DEFAULT 0,
  "botClicks" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TrackedLinkClickDaily_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "TrackedLinkClickDaily_org_day_link_dims_key" ON "TrackedLinkClickDaily"("organizationId","day","trackedLinkId","channel","postId","variantKey","productId");
CREATE INDEX "TrackedLinkClickDaily_organizationId_day_idx" ON "TrackedLinkClickDaily"("organizationId","day");
CREATE INDEX "TrackedLinkClickDaily_organizationId_channel_day_idx" ON "TrackedLinkClickDaily"("organizationId","channel","day");
CREATE INDEX "TrackedLinkClickDaily_organizationId_productId_day_idx" ON "TrackedLinkClickDaily"("organizationId","productId","day");
CREATE INDEX "TrackedLinkClickDaily_organizationId_postId_day_idx" ON "TrackedLinkClickDaily"("organizationId","postId","day");
ALTER TABLE "TrackedLinkClickDaily" ADD CONSTRAINT "TrackedLinkClickDaily_trackedLinkId_fkey" FOREIGN KEY ("trackedLinkId") REFERENCES "TrackedLink"("id") ON DELETE CASCADE ON UPDATE CASCADE;
