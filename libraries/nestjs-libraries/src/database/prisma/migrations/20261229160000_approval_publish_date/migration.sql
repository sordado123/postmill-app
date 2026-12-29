-- Audit 2026-12-28 (channels M9): approval was bound to content revision but
-- not to the publish date (or campaign) the client saw. Rescheduling an
-- approved/pending campaign draft, or moving it to another campaign, now
-- invalidates the approval exactly like a content edit: back to pending,
-- revision bumped (so the external-review reference changes), QUEUE back to
-- DRAFT. 'not_required' and never-approved posts are untouched, and ERROR
-- posts keep their approval so a retry after a failed attempt is not forced
-- through re-review for a system-driven date bump.
-- Additive only (function replacement); written, NOT applied.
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
  -- M9: date/campaign change on a post inside the approval flow.
  IF OLD."creationMethod" <> 'IMPORT' AND OLD.state IN ('DRAFT','QUEUE')
    AND OLD."approvalStatus" IN ('pending','approved','rejected')
    AND ROW(NEW."publishDate", NEW."campaignId") IS DISTINCT FROM ROW(OLD."publishDate", OLD."campaignId")
    -- The approval transition itself (pending -> approved/rejected in the
    -- same write) does not move the date; only a genuine reschedule counts.
    AND NEW."approvalStatus" IS NOT DISTINCT FROM OLD."approvalStatus" THEN
    NEW."approvalStatus" := 'pending'; NEW."approvedRevision" := NULL;
    NEW."approvedById" := NULL; NEW."approvedAt" := NULL;
    NEW."clientApprovedBy" := NULL; NEW."clientApprovedAt" := NULL;
    NEW."clientChangesRequestedBy" := NULL; NEW."clientChangesRequestedAt" := NULL; NEW."clientChangeNote" := NULL;
    NEW."contentRevision" := OLD."contentRevision" + 1;
    IF NEW.state = 'QUEUE' THEN NEW.state := 'DRAFT'; END IF;
  END IF;
  IF OLD."creationMethod" <> 'IMPORT' AND OLD.state IN ('DRAFT','QUEUE','ERROR')
    AND ROW(NEW.content, NEW.image, NEW.settings, NEW.title, NEW.description, NEW."integrationId", NEW."brandId", NEW.delay, NEW."parentPostId", NEW."deletedAt")
      IS DISTINCT FROM ROW(OLD.content, OLD.image, OLD.settings, OLD.title, OLD.description, OLD."integrationId", OLD."brandId", OLD.delay, OLD."parentPostId", OLD."deletedAt") THEN
    INSERT INTO "PostVersion" ("id","postId","organizationId","revision","snapshot")
    VALUES ('pv_' || OLD.id || '_' || OLD."contentRevision", OLD.id, OLD."organizationId", OLD."contentRevision",
      jsonb_build_object('content',OLD.content,'image',OLD.image,'settings',OLD.settings,'title',OLD.title,
        'description',OLD.description,'integrationId',OLD."integrationId",'brandId',OLD."brandId",'delay',OLD.delay,
        'publishDate',OLD."publishDate",'campaignId',OLD."campaignId"))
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
