# Database: Prisma schema & migration workflow

Prisma 6.5.0 (pinned — every script invokes `pnpm dlx prisma@6.5.0` or the workspace-pinned
`pnpm exec prisma`). PostgreSQL. **Production is live with many users — migrations apply
against the production DB at boot, so every schema change must be backward-compatible.**

| Fact | Value |
|---|---|
| Schema | `libraries/nestjs-libraries/src/database/prisma/schema.prisma` |
| Migrations | `libraries/nestjs-libraries/src/database/prisma/migrations/` — committed; fixed `0_init` baseline (June 2026) + later timestamped migrations |
| Client access | `PrismaService` / `PrismaRepository<T>` / `PrismaTransaction` in `libraries/nestjs-libraries/src/database/prisma/prisma.service.ts` |
| Canonical apply path | `prisma migrate deploy` (CI, backend boot, production) |
| `db push` | **Local prototyping only — never the apply path for a shared/production DB** |

## Scripts (root `package.json`)

| Script | What it does |
|---|---|
| `pnpm run prisma-generate` | Regenerate the Prisma client. Runs automatically via `postinstall`; run it again after every schema edit. |
| `pnpm run prisma-migrate-dev` | `migrate dev` — authors a new migration from your schema edit and applies it to the local dev DB. **It does not git-commit; commit the generated `migrations/<ts>_<name>/migration.sql` yourself.** |
| `pnpm run prisma-schema-diff` | Prints the SQL diff between `$DATABASE_URL` and `schema.prisma` (review before committing). |
| `pnpm run prisma-schema-check` | Pipes that diff through the destructive guard `tools/db/schema-destructive-guard.mjs` (via `tools/db/schema-check.sh`); `-- --file x.sql` guards a saved diff instead. |
| `pnpm run prisma-migrate-deploy` | `migrate deploy` — applies committed migrations. |
| `pnpm run prisma-migrate-deploy-safe` | `node tools/db/migrate-deploy-safe.mjs` — see below. |
| `pnpm run prisma-migrate-resolve` | `migrate resolve` — mark a failed/rolled-back migration in `_prisma_migrations`. |
| `pnpm run prisma-db-push` | `db push --accept-data-loss` (the flag is baked in — destructive on a non-throwaway DB). Local only. |
| `pnpm run prisma-db-pull` | Introspect an existing DB into `schema.prisma`. |
| `pnpm run prisma-reset` | `migrate reset --force` — drop the local DB and replay every committed migration, leaving a complete `_prisma_migrations` history. Local only: refuses a non-loopback `DATABASE_URL` or `NODE_ENV=production`; `PRISMA_RESET_ALLOW_HOST=<host>` overrides. |

### Reset verification

`pnpm run prisma-reset` must leave a deploy-safe history, not a db-push schema with no
migration rows. Against a throwaway local DB:

```bash
pnpm run prisma-reset
pnpm run prisma-migrate-deploy-safe
```

The second command must exit `0` and print `No pending migrations to apply.` (no P3005
baseline attempt). Confirm there are no failed rows:

```sql
SELECT migration_name FROM _prisma_migrations
WHERE finished_at IS NULL OR rolled_back_at IS NOT NULL;
```

The regression test (`TEST_DATABASE_ADMIN_URL=... node --test tools/db/prisma-reset.test.mjs`)
performs this reset + deploy sequence against a temporary database and asserts the same result.

## Schema-change recipe

1. Edit `libraries/nestjs-libraries/src/database/prisma/schema.prisma`.
2. `pnpm run prisma-migrate-dev` — generates `migrations/<timestamp>_<name>/migration.sql` and applies it locally.
3. `pnpm run prisma-generate` — sync the client.
4. `pnpm run prisma-schema-diff` — eyeball the SQL that production will run.
5. `pnpm run prisma-schema-check` — destructive guard must pass (see below).
6. Commit **both** the schema edit and the new migration directory together. A schema edit committed without its migration fails the CI drift gate.
7. Other environments pick it up via `pnpm run prisma-migrate-deploy` (or the `-safe` wrapper).

## Safety rules (migrations run against the live production DB)

- New columns: **nullable or with a `DEFAULT`**. `ADD COLUMN ... NOT NULL` without a default breaks the apply on existing rows and is flagged by the guard.
- Existing columns: **do not make a nullable column required in place**. `ALTER COLUMN ... SET NOT NULL` fails when any existing row contains `NULL`; backfill every row first, then make the column required in a later migration. The guard flags it.
- Renames/drops are destructive. Use expand-contract:
  1. **Expand**: add the new column/table alongside the old; dual-write/backfill.
  2. Deploy code that reads the new shape.
  3. **Contract**: drop the old column in a **later** migration (separate release).
- To land a reviewed destructive change, set `ALLOW_DESTRUCTIVE_SCHEMA=true` (CI: repo variable under Settings → Secrets and variables → Actions → Variables; local: env var) to clear the guard. The guard exits 0 with an override notice.
- Enum values can be **added** (`ALTER TYPE ... ADD VALUE`) but not removed without recreating the type (destructive, manual SQL).
- **Partial indexes** (e.g. `... WHERE "isActive" = true`) are not representable in the Prisma schema. Add them in the forward migration and document the invariant with a schema comment; `prisma migrate diff` ignores unsupported partial indexes, so the drift gate stays clean. Precedent: `20261212020000_provider_config_single_active` (at most one active provider config per org).

### Destructive guard — `tools/db/schema-destructive-guard.mjs`

Reads forward-migration SQL (stdin or `--file`) and flags: `DROP TABLE`, `DROP COLUMN`,
`DROP CONSTRAINT`, `DROP TYPE`, in-place renames (`RENAME COLUMN`, `RENAME CONSTRAINT`,
`RENAME TO`), `ADD COLUMN ... NOT NULL` without `DEFAULT`, and `ALTER COLUMN ... SET NOT NULL` (a
nullable-to-required change that fails on existing `NULL` rows). It also reports **needs a data
pre-check** findings for `CREATE UNIQUE INDEX`, `ALTER COLUMN ... SET DATA TYPE|TYPE` changes, and
`ALTER TABLE ... ADD [CONSTRAINT ...] FOREIGN KEY` when they target an existing table (partial
unique indexes — `CREATE UNIQUE INDEX ... WHERE ...` — are exempt because PostgreSQL has no
`ALTER TABLE ... ADD CONSTRAINT UNIQUE` form for a predicate; their migration must clean up rows
first. A table created earlier in the same migration is exempt only when its `CREATE TABLE` is unconditional and
row-free — `IF NOT EXISTS` and `AS SELECT`/CTAS targets count as existing — and the exemption follows
migration execution order through executed `DO`/`EXECUTE` bodies (a table created inside a
conditional, looped or exception-handled DO/EXECUTE body is not exempt) and decoded `U&"..."` relation
names; SQL-standard `BEGIN ATOMIC` function bodies are not treated as executed). Prisma's diff spells a rename as `DROP` + `ADD`,
so the rename rules only matter for hand-written migration SQL. The ADD COLUMN and SET NOT NULL
rules are evaluated per clause, not per statement: Prisma folds many changes into one
`ALTER TABLE`, so a nullable `ADD COLUMN` is not blamed for an unrelated `DROP NOT NULL` /
`SET NOT NULL` in the same statement, while each `SET NOT NULL` is still reported on its own.
Commas inside type parentheses (`DECIMAL(10,2)`) or string defaults do not split a clause.
PostgreSQL also lets `ALTER TABLE` column operations omit the `COLUMN` keyword (`DROP "y"`,
`ADD "y" ...`, `ALTER "y" ...`, `RENAME "y" TO "z"`); the guard recognises those spellings too,
without mistaking `DROP NOT NULL`, `ADD CONSTRAINT`, `ALTER TABLE`, `ALTER INDEX ... RENAME TO`,
or `ALTER TYPE ... RENAME VALUE` for a table/column/constraint change. `ALTER TABLE ... DROP type`
remains a column drop, not a `DROP TYPE` statement.
Pre-check findings can be acknowledged **per statement** with a SQL comment on the
line immediately before the statement:

```sql
-- schema-guard: data-precheck the migration deduplicates before building the index
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
```

The reason is required and must be non-empty. An acknowledged finding is reported as
acknowledged and does not fail the guard. Use it only when the migration itself dedups
or cleans up orphan rows before that statement, or when the target table is known to be
empty (for example, a table created in this migration). Only pre-check findings can be
acknowledged this way: `DROP`, renames, `ADD COLUMN ... NOT NULL` without `DEFAULT`, and
`ALTER COLUMN ... SET NOT NULL` findings can never be acknowledged with the comment and
still require expand/contract (or the reviewed `ALLOW_DESTRUCTIVE_SCHEMA=true` override).
A comment only covers the statement immediately after it, not later statements.
`--ignore-data-prechecks` suppresses only the pre-check findings (used for the
accumulated `origin/main` schema diff; added migration files run with every finding
enabled). Exit codes: `1` = findings and no override; `0` = clean or
`ALLOW_DESTRUCTIVE_SCHEMA=true`; `2` = empty input (upstream diff failed). The timestamp guard
`tools/db/migration-timestamp-guard.mjs` pins the four allowlisted release/v1.7.0 migration names
instead of allowing any pair under those timestamps; with `--base-ref`/`--base-dir` it also rejects
a new migration that sorts before the latest base migration.

## CI gates — `.github/workflows/test.yml` (workflow `Test`, job `db`; the required `test` check waits on it)

Runs against a service container `postgres:17-alpine` (`postmill-local`/`postmill-local-pwd`, db `postmill-db-local`).

1. **Migration drift check** (step `Migration drift check`):
   - `node tools/db/migration-timestamp-guard.mjs` fails if two migration directories share the same
     14-digit timestamp prefix; the only allowed pairs are the intentional `20261208120001_*` and
     `20261208120002_*` release/v1.7.0 names restored by KAN-2351. Unit tests:
     `node --test tools/db/migration-timestamp-guard.test.mjs` (wired into the Database tooling unit
     tests step).
   - `pnpm run prisma-migrate-deploy-safe` applies committed migrations (`0_init` + later) to the empty CI DB.
   - `pnpm exec prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel libraries/.../schema.prisma --exit-code` must exit `0`; exit `2` (divergence) fails the job. A schema edit without a matching migration is caught here.
   - Runtime-only `mastra_*` tables live outside the Prisma schema and cannot appear as drift (app never boots in CI).
2. **Destructive guard vs origin/main** (step `Destructive schema guard (vs origin/main)`): diffs `origin/main`'s `schema.prisma` against the branch schema, pipes to `tools/db/schema-destructive-guard.mjs --file`, gated by the `ALLOW_DESTRUCTIVE_SCHEMA` repo variable.
3. **Added migration SQL guard** (step `Destructive schema guard (added migrations)`): resolves the event base ref, checks migration ordering with `migration-timestamp-guard.mjs --base-ref`, and runs `schema-destructive-guard.mjs --file` on every `migration.sql` directory added relative to that ref (hand-written SQL is otherwise invisible to `migrate diff`).
4. **Upgrade regression runs**: `tools/db/migration-upgrade.test.mjs` applies base migrations then head migrations from both `release/v1.7.0` and `v1.6.0`.

## migrate-deploy-safe vs postmill-migrate.sh

- **`tools/db/migrate-deploy-safe.mjs`** (`pnpm run prisma-migrate-deploy-safe`; used by `pm2-run`, CI and the production container entrypoint): `migrate deploy` plus one recovery — on a DB created by the old `db push` workflow (tables present, no `_prisma_migrations` history) a bare deploy aborts with **P3005 "database schema is not empty"**; the wrapper detects P3005, baselines `0_init` via `migrate resolve --applied 0_init`, and re-deploys. One-time, idempotent. Pass `--no-baseline` to make P3005 a hard failure before any `migrate resolve`; the container entrypoint does this so an unattended boot never records a baseline for an unknown database. It prefers the workspace `node_modules/.bin/prisma` and falls back to `pnpm dlx`, so the runtime image (no pnpm) can run it. Sharp edge: the baseline marks `0_init` applied **without verifying the live DB matches it** — valid only for a **pre-migrations** DB pushed from the `0_init` baseline schema. `0_init` is the fixed June 2026 baseline (the schema before `migrations/20260629151301_campaign_metadata`), not a snapshot of the current schema: the timestamped migrations after it add every later change. A DB pushed from an older or otherwise different schema must not be baselined; for a local DB, empty it and re-apply the committed migrations with `pnpm dlx prisma@6.5.0 migrate reset --schema ./libraries/nestjs-libraries/src/database/prisma/schema.prisma` (or drop the database and run `pnpm run prisma-migrate-deploy-safe`); for a shared DB, restore a backup instead.
- **`tools/db/postmill-migrate.sh`**: operator helper that runs `prisma migrate deploy` **inside the running Docker container** (`POSTMILL_CONTAINER`, default `postmill` — the compose `container_name`) via the image's own `node_modules/.bin/prisma` (the runtime image has no pnpm). The production entrypoint already applies migrations before serving traffic, so this helper is for manual recovery or explicit re-application; it has no P3005 baseline recovery (that is `migrate-deploy-safe`). Not part of the normal dev workflow.

## Data backfills (blob → row, one-time)

Cross-table data moves that need application code (JSON slice → columns, re-encryption) live in
`libraries/nestjs-libraries/src/database/seeds/backfill.service.ts`, **not** in migration SQL and
not in `tools/db`. `BackfillService` runs at every boot; register a one-time step with
`_runStep(label, fn, true)` — it is ledger-gated (`backfill:<label>`) so it runs exactly once per
deployment, must be idempotent anyway (write only rows still in the legacy state), and must never
throw on missing targets (`updateMany`, not `update`). A step that can run past 5 s (per-row
FS/network or crypto work, or per-org seeding such as `backfillDefaultModels`) must use
`_runOneTimeStepOutsideTransaction(label, fn)` instead: Prisma's
interactive transaction has a 5 s default timeout and would abort it (P2028) on every boot. Precedents:
`migrateRagSettingsMediaProviders`, `migrateOrgBudgetCaps`. A one-time step that only emits events
uses `_runOneTimeSideEffect(label, fn)` instead: it uses the same `backfill:<label>` ledger key,
runs outside a transaction, and writes the marker only after `fn` resolves. Reconciliation steps
(the default) also repair rows an older binary still running during a rolling deploy can produce in
an old shape: for example `skool legacy cookie rows` re-encrypts the pre-v1.7 signed-JWT Skool
cookie rows (or flags them `refreshNeeded`, keeping the stored value, when they cannot be verified).
Register that step **after** `legacy secret re-encryption`, because a pre-v1.0 AES-CBC cookie is not
a signed JWT and must be rewritten by the legacy step first. Keep `legacy secret re-encryption` the
last one-time step. The `notification deliveries` reconciliation
(`backfillNotificationDeliveries`) follows the same loop: old replicas during a rolling deploy
insert `Notifications` rows with `recipientScoped = false` and no `NotificationDelivery` rows,
head reads keep those rows visible/unread through legacy compatibility, and each boot
materializes deliveries for those legacy rows only and flips the flag without duplicating rows
(scoped rows are never re-expanded, and deleted target users are skipped). `tools/db` is for
operator-invoked one-shots that a runbook names.

## Rollback

No down-migrations. Rollback = expand-contract in reverse: ship a new forward migration
restoring the previous shape. For a migration that failed mid-apply, use
`pnpm run prisma-migrate-resolve` to mark it rolled-back/applied after manual repair.

## Enum additions for new providers

- **Storage providers**: extend `enum StorageProviderType` in `libraries/nestjs-libraries/src/database/prisma/schema.prisma` — read the enum for its current values; do not copy a value list from docs. Precedent migration: `migrations/20260714150606_add_medialocker_storage_type/migration.sql` — one line: `ALTER TYPE "StorageProviderType" ADD VALUE 'MEDIALOCKER';`. See `agents/providers/storage.md`.
- **Login providers**: extend `enum Provider` in `libraries/nestjs-libraries/src/database/prisma/schema.prisma` — read the enum for its current values; do not copy a value list from docs. Precedent migrations: `migrations/20260830130000_add_facebook_x_linkedin_auth_providers/migration.sql` and `migrations/20260915120000_add_apple_auth_provider/migration.sql` — one `ALTER TYPE "Provider" ADD VALUE '<VALUE>';` line per new value. See `agents/providers/auth.md`.
- Other provider domains (AI/media/shortlink/VPN/contentpack/email) key their config rows on string ids, not enums — no enum change needed. See `agents/providers/overview.md`.

## Access convention

Only repositories touch Prisma — `*.repository.ts` under
`libraries/nestjs-libraries/src/database/prisma/<domain>/`, built on
`PrismaService` / `PrismaRepository<T>` / `PrismaTransaction`
(`database/prisma/prisma.service.ts`). Controllers/services never call Prisma directly;
sanctioned exceptions (seeders, cross-domain leaf-reads) are enumerated in
`agents/backend.md`. Connection-pool tuning via env `DATABASE_CONNECTION_LIMIT` /
`DATABASE_POOL_TIMEOUT` (appended to `DATABASE_URL` by `PrismaService` when set).

## Data model overview (read `schema.prisma` for ground truth)

| Domain | Key models |
|---|---|
| File library | `File`, `FileFolder`, `FileUsageEvent` |
| Identity / RBAC / sessions | `User`, `UserProfile`, `Session`, `AppRole`, `Permission`, `AppRolePermission` |
| Org | `Organization`, `UserOrganization`, `OrgPortabilityJob` |
| Channels | `Integration`, `OrgProviderConfiguration` |
| Posts / comments / client sharing | `Post`, `Comments`, `PostCommentRead`, `Media`, `CalendarShare`. `Post.publishDate`/`integrationId` may be null only for `DRAFT`; scheduling and publishing require both. |
| Designer | `Design`, `DesignBatch`, `DesignVersion`, `DesignShare`, `DesignShareComment`, `DesignTemplate`, `DesignTemplateFolder`, `DesignerRecentOpen`, `AiDesignerSession` |
| Brands | `AIBrandProfile`, `BrandHashtagSet`, `AIContentIndex` |
| Provider configs | `AIOrgProviderConfig`, `MediaProviderConfig`, `StorageProviderConfig`, `OrgShortLinkConfig`, `OrgVpnConfig`, `ContentPackConfig`, `AuthProviderConfig`, `CommsProviderConfig` (+ per-user `CommsUserLink`) |
| Billing | `Subscription`, `SubscriptionCancellationFeedback`, `Credits` |
| Notifications | `Notifications`, `NotificationRead`, `NotificationPreference`, `NotificationDigestQueue`, `NotificationDigestDelivery` |
| Analytics | `AnalyticsSnapshot`, `PostAnalyticsSnapshot`, `AnalyticsAnomaly`, `AnalyticsAlertRule`, `AnalyticsShare` |
| Webhooks | `Webhooks` |

Organization posting pause uses nullable `Organization.pausedAt`/`pausedById` for the active
transition. Nullable `Post.pausedAt` is a durable hold on missed work: the recovery finder and
ordinary atomic publish claim exclude it until an explicit reschedule clears it. Pause/resume history
is in `AuditLog`; clearing the organization pause must not clear missed-post holds automatically.
Recurring execution uses `Post.repeatGeneration` to invalidate superseded restart chains and
`Post.lastRepeatOccurrence` for the atomic per-occurrence publish claim. The repeat claim is gated by
the organization pause, active generation and occurrence cursor, not `Post.pausedAt`, so a
resume-dispatched future repeat can proceed while its missed-post hold remains visible. The nullable
`Organization.resumeDispatchPausedAt`/`resumeDispatchPendingAt` cursors retain the earliest
unfinished pause and latest post-commit transition until every resume dispatch succeeds. Later pause
cycles preserve that intent; an already-unpaused Resume retries it, and completion clears it only when
both the pending timestamp and `resumeDispatchClaimedAt` claimant still match. A conditional claim
serializes retries, with a five-minute stale-claim recovery window.

`AuditLog.organizationId` is nullable so the `organization.delete` tombstone can be written after
the organization row is gone; the deleted id stays in `entityId`/`details`. `DeletionService`
still erases ordinary org-scoped audit rows and writes the tombstone inside the deletion
transaction, so a successful erasure can never be missing its audit event.

## Checklist

- [ ] Schema edit accompanied by a committed migration from `pnpm run prisma-migrate-dev` (same commit).
- [ ] `pnpm run prisma-generate` run after the schema edit.
- [ ] `pnpm run prisma-schema-diff` reviewed; `pnpm run prisma-schema-check` clean (or override justified).
- [ ] New columns nullable or defaulted; renames/drops done expand-contract with the contract step in a later migration.
- [ ] No `db push` against a shared/production DB; apply path is `migrate deploy` / `prisma-migrate-deploy-safe`.
- [ ] New storage/login provider: `StorageProviderType` / `Provider` enum value added via `ALTER TYPE ... ADD VALUE` migration.
- [ ] Prisma access only from `*.repository.ts` (see `agents/backend.md` for exceptions).
- [ ] CI `Test` workflow drift gate and destructive-guard step green.

## Organicat brand commercial memory

AIBrandProfile.businessProfile stores the bounded, validated commercial brief; businessProfileRevision is its optimistic concurrency counter. BrandsRepository.updateBusinessProfile holds the organization lock, checks the caller revision and increments it atomically. Only the dedicated DTO/endpoint writes this field; general brand updates preserve it. AIModelProvider loads the current brief with the voice and excludes expired, inactive or unconfirmed products before building its prompt/cache context. Reference URLs are stored as data and are not automatically fetched.

## Publication editorial revisions

Migration 20261228150000_publication_safety adds Post.contentRevision/approvedRevision/publishOutcome, PostVersion and PublicationDelivery. Database triggers archive the last 50 editorial versions per post and invalidate reviews across every writer. Thread review invalidation is a deferred constraint trigger to avoid updating another row targeted by the same bulk statement. Keep triggers with their migration; Prisma schema alone does not express them. Restoring a version edits a draft only and never restores its old destination or schedule. Unknown outcomes cannot be edited or requeued until explicit reconciliation. Delivery receipts whitelist identifiers, public links and status; no credentials or vendor exception bodies.

Upgrade guard 20261228151000_publication_upgrade_guard marks legacy attempted PUBLISHING rows without a delivery record, and existing explicit unknown-outcome errors, for manual verification. Do not reset these rows into the queue during deployment. Deploy order (audit L2): stop publishing workers, migrate, then deploy new code — rows attempted by old workers after the guard runs are not covered; the guard appends its message to the original `error` instead of discarding it.

Audit lows (schema L1/L4, migration `20261229220000_audit_low_schema`, additive, written not applied here): thread invalidation now archives the root snapshot and bumps the root `contentRevision` once per transaction (transaction-local flag), not once per edited reply; the editorial retention delete already kept exactly the last 50 archived revisions (`new-50..new-1`), so it was left unchanged. `ProductionAsset`, `PilotPolicy` and `BrandPersonalization` gained `createdAt` (existing rows get the migration timestamp). `SalesPage.slug` is unique per organization on purpose — the public path is `/share/p/<id>/<slug>` and the id resolves the page.

## Research and strategy

ResearchSource/Observation/Idea/Strategy/StrategySlot are organization- and brand-scoped. Observation uniqueness covers source, external identity, declared window and capture time. Source policy changes and imports serialize on the brand row; strategy generation rechecks referenced permissions in its transaction. Strategy/slot revisions prevent stale writes; pinned, approved or manual slots are preserved. Settings and slot changes increment strategy revision. Keep unrelated database objects when deriving additive migrations from a live schema.

## Organicat production persistence

ProductionRecipe, ProductionProject, ProductionAsset, ProductionOutput and ProductionTask are tenant/brand scoped through ProductionRepository. Project revisions preserve independent outputs; recipes are copied into each piece. ProductionTask has a durable unique (projectId,key) claim: uncertain operations are not blindly replayed. Post.productionKey is nullable and unique per organization (`@@unique([organizationId, productionKey])`, audit M6 — see below); PostsRepository inserts a channelless DRAFT with that key atomically, returning the prior row without edits on retry, including after deletion. Production sourceSlotId records provenance; references are rechecked through ResearchService.

## Organicat pilot/commerce brand FKs

PilotOperation, CrmContact, CrmInteraction, SalesPage, AbExperiment, SaleRecord, AutomationRule, AgencyPortalLink and BrandPersonalization carry `brand AIBrandProfile @relation(fields: [brandId], onDelete: Cascade)` plus a `brandId` index (migration `20261228230000_brand_fk_pilot_commerce`, audit 2026-12-28 item 9). Deleting a brand therefore erases its CRM/sales/portal rows and its pilot operations (runs/events/spends cascade from the operation) in the same transaction — no separate stop-the-pilot guard in brand deletion is needed, and anything that must be retained must be exported before the brand is deleted. The migration adds the FKs `NOT VALID` so pre-existing orphans cannot block `migrate deploy` and no orphan row is deleted by the migration; per deployment, resolve orphans by operator decision (an enabled orphan PilotOperation first) and `VALIDATE CONSTRAINT` each `*_brandId_fkey` — exact SQL is in the migration header. New orphans are impossible from the moment the migration applies. Composite `(brandId, organizationId)` tenant FKs (audit M1) remain open.

## Organicat audit schema hardening (2026-12-28, remaining schema items)

Migration `20261229120000_audit_schema_hardening` (additive, written not applied here) adds the three missing `organizationId` FKs — `PostVersion`, `PublicationDelivery`, `PilotSpend`, all `ON DELETE CASCADE`, added `NOT VALID` like the brand FKs above, with the same orphan-resolution + `VALIDATE CONSTRAINT` follow-up per deployment (`TrialClaim.organizationId` stays FK-free on purpose). It backfills `PilotSpend.scopeKeys` NULLs to `'{}'` and sets the column default (`@default([])` in schema); `SET NOT NULL` is a later contract step, never in place. NOT VALID CHECKs pin non-negative spend/fee/cost cents, `windowHours >= 0` and `CrmInteraction.confidence` in 0..1 (`SaleRecord.amountCents` stays unchecked: refund lines are negative by design) — validate them with the FKs after checking for violating rows. The same migration adds the FK-delete/sweep indexes from the audit index table (brandId-leading on Research/Production, contactId/pageId/campaignId, `PilotEvent(runId, createdAt)`, `PilotRun(status, leaseUntil)`, `SalesPageEvent(pageId, createdAt)`, `AgencyPortalLink(expiresAt)`, partial stuck-delivery index); builds are not CONCURRENTLY on these phase tables, so apply in a low-traffic window if they are already large. `20261229120100_post_publish_outcome_unknown_idx` is the single-statement `CREATE INDEX CONCURRENTLY` partial index for the unknown-outcome sweep on Post, following the Post precedent. Composite `(brandId, organizationId)` tenant FKs (audit M1 full) and cascade-vs-ledger retention (M4) remain open decisions, not silently changed; the global `Post.productionKey` unique (M6) was fixed in the mediums pass below.

Performance indexes (audit 2026-12-28 index table, completed): the FK-delete indexes (`brandId` on Pilot/Commerce via `20261228230000` and on Research/Production, `contactId`/`pageId`/`campaignId`, `PilotEvent(runId, createdAt)`), `PilotRun(status, leaseUntil)`, the partial stuck-`PublicationDelivery` index and the partial `Post(publishOutcome) WHERE publishOutcome = 'unknown'` index are in `20261229120000`/`20261229120100` above. `20261229150000_pilot_spend_scope_keys_gin_idx` adds the remaining GIN index on `PilotSpend.scopeKeys` (`@@index([scopeKeys], type: Gin)` in schema, single-statement `CREATE INDEX CONCURRENTLY`); it only pays off once the spend-reserve query filters in SQL (`"scopeKeys" @> ARRAY[...]`) instead of loading rows and filtering in memory — that query change is still open. The deployed production_studio migration already created the global index. Preserve its original checksum. Migration 20261228200100 builds the org-scoped replacement concurrently. If it fails, check for an invalid replacement index and resolve the failed migration before retrying. Keep the global index until the replacement is valid. The P2 list-ordering indexes and the prefix-redundant `ResearchSource(organizationId, brandId)` index drop landed in the mediums pass below.

## Organicat audit mediums (2026-12-28, schema M2/M6/M7)

Migrations `20261229161000_audit_medium_schema`, `20261229161100_post_production_key_org_scope_drop` and `20261229161200_post_production_key_org_scope_idx` (additive, written not applied here). M2: bare-ID references are now FKs — provenance/actor pointers `ON DELETE SET NULL` (ProductionProject.sourceSlotId, ProductionOutput.designId/approvedById/postId, ProductionTask.resetById, PilotRun.outputId/approvedById, PilotEvent.actorId, PilotSpend.reconciledById, CrmContact.ownerId, CrmInteraction.campaignId, SalesPageEvent.experimentId/contactId), `ProductionAsset.fileId` CASCADE, `PilotRun.projectId` RESTRICT so deleting a project cannot erase run/spend history. All `NOT VALID` with the same orphan-resolution + `VALIDATE CONSTRAINT` follow-up. Required `createdById` columns (ProductionProject, PilotOperation, AgencyPortalLink) stay scalar deliberately: an FK needs Restrict (blocks user erasure) or a nullable contract step — operator decision. `ProductionOutput.jobId` stays scalar (external video job, no table). M6 uses a unique (organizationId, productionKey) index. Migration 20261229161100 checks the concurrent replacement before dropping the global index. Migration 20261229161200 verifies the ordered conflict target. Still open in M6: nullable-identityKey duplicate contacts and nullable-externalId duplicate interactions (Postgres NULLs are distinct; fixing needs `NULLS NOT DISTINCT` on PG15+ or required keys — decision), ResearchObservation re-measured-timestamp duplicates, and PilotRun re-run of the same project revision being blocked by its unique key (verify intended). M7: NOT VALID CHECKs for non-negative revisions/attempts/batchIndex and Phase 9 coupon counters; free-text status columns stay unchecked until the enums stabilise. M1 composite tenant FKs and M4 ledger retention (PublicationDelivery/PilotSpend/PilotEvent cascade on parent delete) remain operator decisions. Deploy order for the publication migrations (M3/L2): stop publishing workers, run `prisma migrate deploy`, then deploy new code — the upgrade guard only covers rows attempted before it runs, and its backfills lock `Post` for their scan, so apply in a low-traffic window on large tables.

### Pilot generation slots

PilotRun.strategyKey identifies an operation, local date and batch position. It survives assignment of the real Studio project. Only pending PREPARE runs with a strategy key and revision zero may omit projectId. The project FK still protects linked history. Keep the strategy key unique across all retries, origins and project changes.

### Approved briefs and social automation

PilotRun.briefId and briefRevision preserve the approved research selection even after deletion or edits. Each execution checks the organization, brand, campaign, slot revision and source rights again. CrmContact.socialReplyIdentity binds one channel and author per brand after confirmed opt-in. Revoke that binding when consent or email changes. CrmInteraction.aiState and replyState are conditional claims. A lost outbound result stays UNKNOWN for human review.
