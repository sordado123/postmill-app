-- Trial anti-abuse claims (Organicat F1-02). Salted hashes only; no FK so
-- claims survive organization deletion.
CREATE TABLE "TrialClaim" (
    "signalHash" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TrialClaim_pkey" PRIMARY KEY ("signalHash")
);
CREATE INDEX "TrialClaim_organizationId_idx" ON "TrialClaim"("organizationId");
