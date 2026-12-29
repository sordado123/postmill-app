-- Audit 2026-12-28 (channels A2): a campaign post with approvalStatus NULL
-- published without approval, and editing a thread reply under a NULL-status
-- root did not change the client-review reference. NULL is now reserved for
-- "never approved": campaign posts that legitimately skip the approval flow
-- carry the explicit 'not_required' marker (written by the composer, pilot
-- scheduling and campaign tagging), and the publish claim refuses
-- campaignId + NULL.
--
-- Backfill existing roots so the stricter claim does not strand posts that
-- were scheduled under the old rules: legacy campaign drafts become pending
-- (what the external calendar already displayed), queued/failed campaign
-- posts become not_required. Thread children keep their stored status; only
-- the root gates publication.
UPDATE "Post" SET "approvalStatus" = 'pending'
WHERE "campaignId" IS NOT NULL AND "parentPostId" IS NULL
  AND state = 'DRAFT' AND "approvalStatus" IS NULL;
UPDATE "Post" SET "approvalStatus" = 'not_required'
WHERE "campaignId" IS NOT NULL AND "parentPostId" IS NULL
  AND state IN ('QUEUE', 'ERROR') AND "approvalStatus" IS NULL;

-- Editorial trigger: 'not_required' posts edit like plain scheduled posts
-- (no forced re-approval), while editing a legacy NULL-status campaign
-- draft now lands it in pending instead of leaving the ambiguous NULL.
CREATE OR REPLACE FUNCTION organicat_post_editorial_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."publishOutcome"='unknown' AND ROW(NEW.content,NEW.image,NEW.settings,NEW."integrationId")
    IS DISTINCT FROM ROW(OLD.content,OLD.image,OLD.settings,OLD."integrationId") THEN
    RAISE EXCEPTION 'PUBLICATION_RECONCILIATION_REQUIRED';
  END IF;
  IF OLD."publishOutcome" = 'unknown' AND NEW."publishOutcome" = 'unknown'
    AND NEW.state IN ('QUEUE', 'PUBLISHING') AND NEW.state IS DISTINCT FROM OLD.state THEN
    RAISE EXCEPTION 'PUBLICATION_RECONCILIATION_REQUIRED';
  END IF;
  IF OLD."creationMethod" <> 'IMPORT' AND OLD.state IN ('DRAFT','QUEUE','ERROR')
    AND ROW(NEW.content, NEW.image, NEW.settings, NEW.title, NEW.description, NEW."integrationId", NEW."brandId", NEW.delay, NEW."parentPostId", NEW."deletedAt")
      IS DISTINCT FROM ROW(OLD.content, OLD.image, OLD.settings, OLD.title, OLD.description, OLD."integrationId", OLD."brandId", OLD.delay, OLD."parentPostId", OLD."deletedAt") THEN
    INSERT INTO "PostVersion" ("id","postId","organizationId","revision","snapshot")
    VALUES ('pv_' || OLD.id || '_' || OLD."contentRevision", OLD.id, OLD."organizationId", OLD."contentRevision",
      jsonb_build_object('content',OLD.content,'image',OLD.image,'settings',OLD.settings,'title',OLD.title,
        'description',OLD.description,'integrationId',OLD."integrationId",'brandId',OLD."brandId",'delay',OLD.delay))
    ON CONFLICT ("postId","revision") DO NOTHING;
    NEW."contentRevision" := OLD."contentRevision" + 1;
    DELETE FROM "PostVersion" WHERE "postId" = OLD.id AND revision < NEW."contentRevision" - 50;
    IF (OLD."approvalStatus" IS NOT NULL AND OLD."approvalStatus" <> 'not_required')
      OR (NEW."approvalStatus" IS NOT NULL AND NEW."approvalStatus" <> 'not_required')
      OR (OLD."campaignId" IS NOT NULL AND OLD.state = 'DRAFT' AND OLD."approvalStatus" IS NULL) THEN
      NEW."approvalStatus" := 'pending'; NEW."approvedRevision" := NULL;
      NEW."approvedById" := NULL; NEW."approvedAt" := NULL;
      NEW."clientApprovedBy" := NULL; NEW."clientApprovedAt" := NULL;
      NEW."clientChangesRequestedBy" := NULL; NEW."clientChangesRequestedAt" := NULL; NEW."clientChangeNote" := NULL;
      IF NEW.state IN ('QUEUE','DRAFT') THEN NEW.state := 'DRAFT'; END IF;
    END IF;
  END IF;
  IF NEW."approvalStatus"='approved' AND OLD."approvalStatus" IS DISTINCT FROM 'approved' THEN
    NEW."approvedRevision" := NEW."contentRevision";
  END IF;
  RETURN NEW;
END $$;

-- Thread trigger: a reply edit/insert/delete under a NULL-status campaign
-- draft root must bump the root revision (invalidating the client-review
-- reference) and land it in pending, exactly like a pending/approved root.
-- 'not_required' roots are outside the approval flow and stay untouched.
CREATE OR REPLACE FUNCTION organicat_invalidate_thread_review() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF COALESCE(NEW."parentPostId", OLD."parentPostId") IS NOT NULL AND (TG_OP <> 'UPDATE' OR NEW."contentRevision" > OLD."contentRevision") THEN
    UPDATE "Post" SET "approvalStatus"='pending', "approvedRevision"=NULL,
      "approvedById"=NULL,"approvedAt"=NULL,"clientApprovedBy"=NULL,"clientApprovedAt"=NULL,
      state=CASE WHEN state='QUEUE' THEN 'DRAFT'::"State" ELSE state END,
      "contentRevision"="contentRevision"+1
    WHERE "organizationId"=COALESCE(NEW."organizationId",OLD."organizationId") AND "group"=COALESCE(NEW."group",OLD."group") AND "parentPostId" IS NULL
      AND state IN ('DRAFT','QUEUE')
      AND ("approvalStatus" IN ('pending','approved','rejected')
        OR ("approvalStatus" IS NULL AND "campaignId" IS NOT NULL AND state = 'DRAFT'));
  END IF;
  RETURN NEW;
END $$;
