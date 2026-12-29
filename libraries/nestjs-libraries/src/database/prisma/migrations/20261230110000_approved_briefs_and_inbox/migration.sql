ALTER TABLE "PilotRun" ADD COLUMN "briefId" TEXT, ADD COLUMN "briefRevision" INTEGER;
ALTER TABLE "CrmInteraction" ADD COLUMN "aiState" TEXT, ADD COLUMN "replyState" TEXT,
  ADD COLUMN "replyRuleId" TEXT, ADD COLUMN "replyClaimedAt" TIMESTAMP(3), ADD COLUMN "replyRemoteId" TEXT;
ALTER TABLE "AutomationRule" ADD COLUMN "authorizedById" TEXT;
ALTER TABLE "CrmContact" ADD COLUMN "socialReplyIdentity" TEXT, ADD COLUMN "socialReplyAuthorizedAt" TIMESTAMP(3);
-- schema-guard: data-precheck the new social identity is nullable, all existing values are NULL
CREATE UNIQUE INDEX "CrmContact_organizationId_brandId_socialReplyIdentity_key" ON "CrmContact"("organizationId", "brandId", "socialReplyIdentity");
