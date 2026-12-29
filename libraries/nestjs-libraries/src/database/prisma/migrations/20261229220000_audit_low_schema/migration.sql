-- Audit 2026-12-28 lows (schema L1/L4). Additive only; written, NOT applied
-- in this environment. Apply with `prisma migrate deploy`.
--
-- L4: ProductionAsset/PilotPolicy/BrandPersonalization had updatedAt but no
-- createdAt. Existing rows get the migration timestamp (their true creation
-- time is unknown); new rows use the column default.
ALTER TABLE "ProductionAsset" ADD COLUMN "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "PilotPolicy" ADD COLUMN "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "BrandPersonalization" ADD COLUMN "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- L1: thread review invalidation is a deferred per-row constraint trigger,
-- so editing N replies in one transaction bumped the root contentRevision
-- N times and archived no root snapshot (history gaps). Now the first
-- deferred firing per root per transaction archives the root's current
-- revision (same snapshot shape/pruning as the editorial trigger: last 50)
-- and bumps once; later firings in the same transaction are no-ops via a
-- transaction-local flag. Separate transactions still bump separately.
-- The approval predicate is unchanged from 20261229140000.
-- (The editorial retention delete `revision < new - 50` already keeps
-- exactly the last 50 archived revisions new-50..new-1; no change there.)
CREATE OR REPLACE FUNCTION organicat_invalidate_thread_review() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  root RECORD;
  flag TEXT;
BEGIN
  IF COALESCE(NEW."parentPostId", OLD."parentPostId") IS NOT NULL AND (TG_OP <> 'UPDATE' OR NEW."contentRevision" > OLD."contentRevision") THEN
    FOR root IN SELECT * FROM "Post"
    WHERE "organizationId"=COALESCE(NEW."organizationId",OLD."organizationId")
      AND "group"=COALESCE(NEW."group",OLD."group") AND "parentPostId" IS NULL
      AND state IN ('DRAFT','QUEUE')
      AND ("approvalStatus" IN ('pending','approved','rejected')
        OR ("approvalStatus" IS NULL AND "campaignId" IS NOT NULL AND state = 'DRAFT'))
    FOR UPDATE
    LOOP
    flag := 'organicat.thread_rev_' || root.id;
    IF COALESCE(current_setting(flag, true), '') = '1' THEN
      CONTINUE;
    END IF;
    PERFORM set_config(flag, '1', true);
    INSERT INTO "PostVersion" ("id","postId","organizationId","revision","snapshot")
    VALUES ('pv_' || root.id || '_' || root."contentRevision", root.id, root."organizationId", root."contentRevision",
      jsonb_build_object('content',root.content,'image',root.image,'settings',root.settings,'title',root.title,
        'description',root.description,'integrationId',root."integrationId",'brandId',root."brandId",'delay',root.delay,
        'publishDate',root."publishDate",'campaignId',root."campaignId"))
    ON CONFLICT ("postId","revision") DO NOTHING;
    DELETE FROM "PostVersion" WHERE "postId" = root.id AND revision < (root."contentRevision" + 1) - 50;
    UPDATE "Post" SET "approvalStatus"='pending', "approvedRevision"=NULL,
      "approvedById"=NULL,"approvedAt"=NULL,"clientApprovedBy"=NULL,"clientApprovedAt"=NULL,
      state=CASE WHEN state='QUEUE' THEN 'DRAFT'::"State" ELSE state END,
      "contentRevision"="contentRevision"+1
    WHERE id = root.id;
    END LOOP;
  END IF;
  RETURN NEW;
END $$;
