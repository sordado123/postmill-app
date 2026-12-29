-- Meta Facebook Login for Business / Instagram Unified Login: store the
-- client business id minted with the token (needed for Token Management API
-- refresh/revoke). Nullable: classic/legacy channels have none.
ALTER TABLE "Integration" ADD COLUMN IF NOT EXISTS "clientBusinessId" TEXT;
