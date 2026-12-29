-- Platform-owned OAuth apps for SaaS one-click channel connect.
-- Credentials are AES-GCM encrypted (same scheme as OrgProviderConfiguration).
CREATE TABLE IF NOT EXISTS "PlatformProviderConfiguration" (
    "id" TEXT NOT NULL,
    "identifier" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "clientId" TEXT,
    "clientSecret" TEXT,
    "additionalConfig" TEXT,
    "version" TEXT NOT NULL DEFAULT 'v1',
    "promotedFromOrgId" TEXT,
    "updatedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PlatformProviderConfiguration_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "PlatformProviderConfiguration_identifier_key"
    ON "PlatformProviderConfiguration"("identifier");

-- Instance-owner bootstrap: there is no other path that sets isSuperAdmin,
-- so a fresh SaaS deployment would have nobody able to manage platform apps.
-- Promote the earliest activated user, only when no super admin exists yet.
UPDATE "User" SET "isSuperAdmin" = true
WHERE "id" = (
    SELECT "id" FROM "User"
    WHERE "activated" = true
    ORDER BY "createdAt" ASC
    LIMIT 1
)
AND NOT EXISTS (SELECT 1 FROM "User" WHERE "isSuperAdmin" = true);
