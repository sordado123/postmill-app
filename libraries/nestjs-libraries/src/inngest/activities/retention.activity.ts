import { Injectable, Logger, Optional } from '@nestjs/common';
import { getRetentionDays } from '@postmill-ai/nestjs-libraries/analytics/analytics-aggregation';
import { RetentionRepository } from '@postmill-ai/nestjs-libraries/database/prisma/retention/retention.repository';
import { FileService } from '@postmill-ai/nestjs-libraries/database/prisma/file/file.service';
import { StorageCleanupService } from '@postmill-ai/nestjs-libraries/database/prisma/storage/storage-cleanup.service';
import { BackfillService } from '@postmill-ai/nestjs-libraries/database/seeds/backfill.service';
import { DeletionService } from '@postmill-ai/nestjs-libraries/database/prisma/users/deletion.service';
import {
  ORG_DATA_RETENTION_DAYS,
  isOrgRetentionPurgeDue,
  orgRetentionAnchor,
  orgRetentionPurgeDueAt,
} from '@postmill-ai/helpers/organicat/privacy-observability';

const MS_PER_DAY = 86_400_000;

/**
 * RetentionActivity (ENHANCEMENTS_2 I3 + I4c) — bounded, logged, non-fatal retention
 * for the tables that otherwise grow unbounded, plus the IP/agent retention bound.
 *
 * Mirrors `AnalyticsActivity.pruneAndRollupSnapshots`: each prune is wrapped so one
 * failure never aborts the others, every window is env-tunable with a documented
 * default, and counts are logged. Hard-purges run in capped batches so a backlog
 * can't lock the table or blow the step timeout (the next cron tick continues).
 *
 * Most Prisma access lives in `RetentionRepository`; this activity is a thin
 * orchestrator over it. The repository still touches `PrismaService` directly —
 * sanctioned cross-table maintenance exception (same as the seeders /
 * `DeletionService`). File hard-purge goes through `FileService` because it must
 * delete each row's storage object through the owning storage adapter first.
 */
@Injectable()
export class RetentionActivity {
  private readonly _logger = new Logger(RetentionActivity.name);

  constructor(
    private readonly _retentionRepository: RetentionRepository,
    private readonly _fileService: FileService,
    private readonly _storageCleanup: StorageCleanupService,
    @Optional() private readonly _backfill?: BackfillService,
    @Optional() private readonly _deletion?: DeletionService
  ) {}

  async runRetention(): Promise<Record<string, number>> {
    const counts: Record<string, number> = {};
    const now = Date.now();
    const before = (days: number) => new Date(now - days * MS_PER_DAY);

    await this._safe('errors', counts, async () =>
      this._retentionRepository.deleteErrorsOlderThan(
        before(this._days('ERRORS_RETENTION_DAYS', 90))
      )
    );

    await this._safe('notifications', counts, async () =>
      this._retentionRepository.deleteNotificationsOlderThan(
        before(this._days('NOTIFICATIONS_RETENTION_DAYS', 180))
      )
    );

    await this._safe('multipartUploads', counts, async () =>
      this._retentionRepository.deleteIncompleteMultipartUploadsOlderThan(
        before(this._days('MULTIPART_UPLOAD_RETENTION_DAYS', 7))
      )
    );

    await this._safe('mastraTraces', counts, async () =>
      this._retentionRepository.deleteMastraTracesOlderThan(
        before(this._days('MASTRA_TRACE_RETENTION_DAYS', 30))
      )
    );

    await this._safe('fileUsageEvents', counts, async () =>
      this._retentionRepository.deleteFileUsageEventsOlderThan(
        before(this._days('FILE_USAGE_EVENT_RETENTION_DAYS', 30))
      )
    );

    // Heal File rows missing the current storage-identity marker on a periodic
    // cadence too, not only at process boot. Rows written while config metadata
    // was unavailable or by an older replica would otherwise keep the
    // reference guard tripped until the next restart.
    await this._safe('fileStorageIdentities', counts, async () => {
      if (
        typeof this._backfill?.reconcileFileStorageIdentityKeys !== 'function'
      ) {
        return 0;
      }
      return this._backfill.reconcileFileStorageIdentityKeys();
    });

    await this._safe('softDeletedPosts', counts, async () =>
      this._retentionRepository.purgeSoftDeletedPosts(
        before(this._days('SOFT_DELETE_RETENTION_DAYS', 30))
      )
    );

    await this._safe('softDeletedFiles', counts, async () =>
      this._fileService.purgeSoftDeletedFiles(
        before(this._days('SOFT_DELETE_RETENTION_DAYS', 30))
      )
    );

    await this._safe('softDeletedDesignVersions', counts, async () =>
      this._retentionRepository.purgeSoftDeletedDesignVersions(
        before(this._days('SOFT_DELETE_RETENTION_DAYS', 30))
      )
    );

    await this._safe('blankDesigns', counts, async () =>
      this._retentionRepository.purgeBlankDesigns(
        before(this._days('BLANK_DESIGN_RETENTION_DAYS', 1))
      )
    );

    await this._safe('aiDesignerSessions', counts, async () =>
      this._retentionRepository.purgeAiDesignerSessionsOlderThan(
        before(this._days('AI_DESIGNER_SESSION_RETENTION_DAYS', 90))
      )
    );

    await this._safe('userIpAgent', counts, async () =>
      this._retentionRepository.nullUserIpAgentOlderThan(
        before(this._days('IP_RETENTION_DAYS', 90))
      )
    );

    await this._safe('sessionIpAgent', counts, async () =>
      this._retentionRepository.nullSessionIpAgentOlderThan(
        before(this._days('IP_RETENTION_DAYS', 90))
      )
    );

    // Retry storage objects that outlived the organization that owned them
    // (KAN-1168). A missing object is success; transient failures back off and
    // stay queued for the next daily sweep.
    await this._safe('storageCleanup', counts, async () => {
      const result = await this._storageCleanup.processPending();
      this._logger.log(
        `Storage cleanup removed ${result.removed} object(s), ${result.remaining} still pending`
      );
      return result.removed;
    });

    // Org-data retention purge (decisão 2026-12-28): organizations whose
    // subscription ended >= 90 days ago are erased through the same
    // DeletionService path as a manual organization deletion (tombstone
    // first, storage cleanup queued, audit tombstone in-transaction).
    // Fiscal/payment ledgers without an org FK (PaymentEvent,
    // PaymentRefundDecision, TrialClaim) and the ErasureTombstone survive
    // by design; orgs under an ACTIVE legal hold are skipped.
    await this._safe('orgDataPurge', counts, async () => {
      const result = await this.purgeExpiredOrganizations(new Date(now));
      counts.orgDataPurgeHeld = result.held;
      counts.orgDataPurgeDryRun = result.dryRun ? result.candidates : 0;
      return result.purged;
    });

    this._logger.log(`Retention sweep complete: ${JSON.stringify(counts)}`);
    return counts;
  }

  /**
   * Purge organizations past the retention window (90 days after
   * cancellation / paid-period end / grace, whichever is latest).
   *
   * Safety rails:
   * - Dry-run: ORG_DATA_RETENTION_DRY_RUN=true scans + audits candidates
   *   and deletes nothing (operator rehearsal before enabling live).
   * - Legal holds: orgs with an ACTIVE LegalHold are skipped + audited;
   *   if holds cannot be checked (migration pending) the whole step
   *   aborts fail-closed via _safe.
   * - Reactivation re-check: each candidate's subscription is re-read
   *   immediately before deletion; a returning customer (cancelAt
   *   cleared / new period) is skipped.
   * - Bounded: at most ORG_DATA_RETENTION_MAX_PER_RUN orgs per sweep
   *   (default 20, clamped 1..100); the next daily tick continues.
   * - Retention days: ORG_DATA_RETENTION_DAYS may only extend the decided
   *   90-day window, never shorten it.
   * Every candidate decision (purged / held / dry-run / skipped) writes an
   * audit row that survives the purge (organizationId null, org id in
   * entityId/details, no personal data).
   */
  async purgeExpiredOrganizations(now: Date): Promise<{
    candidates: number;
    purged: number;
    held: number;
    skipped: number;
    dryRun: boolean;
  }> {
    const dryRun = process.env.ORG_DATA_RETENTION_DRY_RUN === 'true';
    const retentionDays = Math.max(
      ORG_DATA_RETENTION_DAYS,
      this._days('ORG_DATA_RETENTION_DAYS', ORG_DATA_RETENTION_DAYS)
    );
    const maxPerRun = Math.min(
      100,
      Math.max(
        1,
        Math.floor(
          Number(process.env.ORG_DATA_RETENTION_MAX_PER_RUN) || 20
        )
      )
    );
    const anchorCutoff = new Date(now.getTime() - retentionDays * MS_PER_DAY);
    // Scan a wider window than the purge cap so held/skipped orgs at the
    // head of the queue cannot starve later candidates forever.
    const candidates = await this._retentionRepository.findOrgRetentionCandidates(
      anchorCutoff,
      maxPerRun * 5
    );
    const heldIds = await this._retentionRepository.activeLegalHoldOrgIds(
      candidates.map((c) => c.organizationId)
    );
    let purged = 0;
    let held = 0;
    let skipped = 0;
    for (const candidate of candidates) {
      if (purged >= maxPerRun) break;
      const organizationId = candidate.organizationId;
      const anchor = orgRetentionAnchor(candidate);
      const dueAt = orgRetentionPurgeDueAt(candidate, retentionDays);
      const auditDetails = {
        retentionDays,
        anchorAt: anchor?.toISOString() ?? null,
        purgeDueAt: dueAt?.toISOString() ?? null,
        dryRun,
      };
      if (heldIds.has(organizationId)) {
        held++;
        await this._retentionRepository.auditOrgRetention(
          'organization.retention_held',
          organizationId,
          auditDetails
        );
        continue;
      }
      if (dryRun) {
        await this._retentionRepository.auditOrgRetention(
          'organization.retention_dry_run',
          organizationId,
          auditDetails
        );
        continue;
      }
      if (!this._deletion) {
        throw new Error(
          'DeletionService unavailable; org retention purge cannot run.'
        );
      }
      // Re-check right before the irreversible step: a reactivated
      // subscription (or a hold placed after the scan) aborts this org.
      const fresh =
        await this._retentionRepository.subscriptionForOrgRetention(
          organizationId
        );
      const freshHeld =
        await this._retentionRepository.activeLegalHoldOrgIds([
          organizationId,
        ]);
      if (
        !fresh ||
        !isOrgRetentionPurgeDue(fresh, now, retentionDays) ||
        freshHeld.has(organizationId)
      ) {
        skipped++;
        await this._retentionRepository.auditOrgRetention(
          'organization.retention_skipped',
          organizationId,
          { ...auditDetails, reason: 'recheck' }
        );
        continue;
      }
      await this._retentionRepository.auditOrgRetention(
        'organization.retention_purge_started',
        organizationId,
        auditDetails
      );
      await this._deletion.deleteOrganization(organizationId);
      await this._retentionRepository.auditOrgRetention(
        'organization.retention_purged',
        organizationId,
        auditDetails
      );
      purged++;
    }
    this._logger.log(
      `Org retention purge: candidates=${candidates.length} purged=${purged} held=${held} skipped=${skipped} dryRun=${dryRun} retentionDays=${retentionDays}`
    );
    return { candidates: candidates.length, purged, held, skipped, dryRun };
  }

  purgeMediaQueueArtifacts(): Promise<number> {
    return this._fileService.purgeExpiredMediaQueueArtifacts(new Date());
  }

  /**
   * Parse a retention window in days. Fractional days are valid (0.5 = 12h)
   * and must not be floored to zero: a zero-day cutoff is "now", which makes
   * rows deleted moments ago eligible for a hard purge. Values that cannot
   * produce a usable Date cutoff (including sub-millisecond windows) fall back
   * to the documented default instead.
   */
  private _days(envKey: string, fallback: number): number {
    return getRetentionDays(envKey, fallback);
  }

  private async _safe(
    key: string,
    counts: Record<string, number>,
    fn: () => Promise<number>
  ): Promise<void> {
    try {
      counts[key] = await fn();
    } catch (err) {
      counts[key] = -1;
      this._logger.warn(
        `RetentionActivity: prune "${key}" failed (non-fatal): ${(err as Error)?.message}`
      );
    }
  }
}
