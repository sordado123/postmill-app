ALTER TABLE "Post"
  ADD COLUMN "contentRevision" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "approvedRevision" INTEGER,
  ADD COLUMN "publishOutcome" TEXT;
UPDATE "Post" SET "approvedRevision" = 0 WHERE "approvalStatus" = 'approved';

CREATE TABLE "PostVersion" (
  "id" TEXT NOT NULL PRIMARY KEY, "postId" TEXT NOT NULL, "organizationId" TEXT NOT NULL,
  "revision" INTEGER NOT NULL, "snapshot" JSONB NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PostVersion_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "PostVersion_postId_revision_key" ON "PostVersion"("postId", "revision");
CREATE INDEX "PostVersion_organizationId_postId_idx" ON "PostVersion"("organizationId", "postId");

CREATE TABLE "PublicationDelivery" (
  "key" TEXT NOT NULL PRIMARY KEY, "postId" TEXT NOT NULL, "organizationId" TEXT NOT NULL,
  "kind" TEXT NOT NULL, "occurrence" TEXT NOT NULL, "status" TEXT NOT NULL,
  "result" JSONB, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PublicationDelivery_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "PublicationDelivery_organizationId_postId_idx" ON "PublicationDelivery"("organizationId", "postId");

-- One enforcement point for every writer, including API, MCP, queue and composer.
CREATE FUNCTION organicat_post_editorial_revision() RETURNS trigger LANGUAGE plpgsql AS $$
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
    IF OLD."approvalStatus" IS NOT NULL OR NEW."approvalStatus" IS NOT NULL THEN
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
CREATE TRIGGER organicat_post_editorial_revision BEFORE UPDATE ON "Post"
FOR EACH ROW EXECUTE FUNCTION organicat_post_editorial_revision();

-- Defer thread invalidation until the editing transaction has finished all row
-- writes; a BEFORE row trigger updating its own multi-row target is unsafe.
CREATE FUNCTION organicat_invalidate_thread_review() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF COALESCE(NEW."parentPostId", OLD."parentPostId") IS NOT NULL AND (TG_OP <> 'UPDATE' OR NEW."contentRevision" > OLD."contentRevision") THEN
    UPDATE "Post" SET "approvalStatus"='pending', "approvedRevision"=NULL,
      "approvedById"=NULL,"approvedAt"=NULL,"clientApprovedBy"=NULL,"clientApprovedAt"=NULL,
      state=CASE WHEN state='QUEUE' THEN 'DRAFT'::"State" ELSE state END,
      "contentRevision"="contentRevision"+1
    WHERE "organizationId"=COALESCE(NEW."organizationId",OLD."organizationId") AND "group"=COALESCE(NEW."group",OLD."group") AND "parentPostId" IS NULL
      AND "approvalStatus" IS NOT NULL AND state IN ('DRAFT','QUEUE');
  END IF;
  RETURN NEW;
END $$;
CREATE CONSTRAINT TRIGGER organicat_thread_review AFTER INSERT OR UPDATE OR DELETE ON "Post"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION organicat_invalidate_thread_review();
