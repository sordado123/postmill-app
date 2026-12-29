-- Additive, backward-compatible brand memory. Existing voice/knowledge stays intact.
ALTER TABLE "AIBrandProfile"
  ADD COLUMN "businessProfile" JSONB NOT NULL DEFAULT '{}',
  ADD COLUMN "businessProfileRevision" INTEGER NOT NULL DEFAULT 0;
