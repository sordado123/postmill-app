-- Audit billing M16 (front A, mediums): TrialClaim retention purge scans by
-- createdAt. Additive index only; written, NOT applied in this environment.
-- Apply with `prisma migrate deploy` on the PC/deployment. The purge itself
-- (TRIAL_CLAIM_TTL_DAYS, default 730) runs in the daily billing sweep.
CREATE INDEX IF NOT EXISTS "TrialClaim_createdAt_idx" ON "TrialClaim"("createdAt");
