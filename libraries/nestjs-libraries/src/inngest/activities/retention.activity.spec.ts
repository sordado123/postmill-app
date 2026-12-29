import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { RetentionActivity } from './retention.activity';
import { RetentionRepository } from '@postmill-ai/nestjs-libraries/database/prisma/retention/retention.repository';
import { FileService } from '@postmill-ai/nestjs-libraries/database/prisma/file/file.service';

const RETENTION_ENV_KEYS = [
  'ERRORS_RETENTION_DAYS',
  'NOTIFICATIONS_RETENTION_DAYS',
  'MULTIPART_UPLOAD_RETENTION_DAYS',
  'MASTRA_TRACE_RETENTION_DAYS',
  'SOFT_DELETE_RETENTION_DAYS',
  'BLANK_DESIGN_RETENTION_DAYS',
  'AI_DESIGNER_SESSION_RETENTION_DAYS',
  'IP_RETENTION_DAYS',
];

function makeRepository() {
  return {
    deleteErrorsOlderThan: vi.fn().mockResolvedValue(2),
    deleteNotificationsOlderThan: vi.fn().mockResolvedValue(2),
    deleteIncompleteMultipartUploadsOlderThan: vi.fn().mockResolvedValue(2),
    deleteMastraTracesOlderThan: vi.fn().mockResolvedValue(2),
    deleteFileUsageEventsOlderThan: vi.fn().mockResolvedValue(2),
    purgeSoftDeletedPosts: vi.fn().mockResolvedValue(2),
    purgeSoftDeletedDesignVersions: vi.fn().mockResolvedValue(2),
    purgeBlankDesigns: vi.fn().mockResolvedValue(2),
    purgeAiDesignerSessionsOlderThan: vi.fn().mockResolvedValue(2),
    nullUserIpAgentOlderThan: vi.fn().mockResolvedValue(2),
    nullSessionIpAgentOlderThan: vi.fn().mockResolvedValue(2),
    findOrgRetentionCandidates: vi.fn().mockResolvedValue([]),
    subscriptionForOrgRetention: vi.fn().mockResolvedValue(null),
    activeLegalHoldOrgIds: vi.fn().mockResolvedValue(new Set()),
    auditOrgRetention: vi.fn().mockResolvedValue(undefined),
  } as unknown as RetentionRepository;
}

function makeFileService() {
  return {
    purgeSoftDeletedFiles: vi.fn().mockResolvedValue(2),
    purgeExpiredMediaQueueArtifacts: vi.fn().mockResolvedValue(2),
  } as unknown as FileService;
}

const makeStorageCleanup = () =>
  ({
    processPending: vi.fn().mockResolvedValue({ removed: 2, remaining: 0 }),
  }) as any;

describe('RetentionActivity', () => {
  beforeEach(() => {
    for (const key of RETENTION_ENV_KEYS) delete process.env[key];
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it('runs every prune and reports counts', async () => {
    const repository = makeRepository();
    const fileService = makeFileService();
    const storageCleanup = makeStorageCleanup();
    const activity = new RetentionActivity(repository, fileService, storageCleanup);

    const counts = await activity.runRetention();

    expect(fileService.purgeSoftDeletedFiles).toHaveBeenCalledTimes(1);
    expect(fileService.purgeExpiredMediaQueueArtifacts).not.toHaveBeenCalled();
    expect(counts.softDeletedFiles).toBe(2);
    expect(repository.deleteErrorsOlderThan).toHaveBeenCalledTimes(1);
    expect(repository.deleteNotificationsOlderThan).toHaveBeenCalledTimes(1);
    expect(repository.deleteIncompleteMultipartUploadsOlderThan).toHaveBeenCalledTimes(1);
    expect(repository.deleteMastraTracesOlderThan).toHaveBeenCalledTimes(1);
    expect(repository.deleteFileUsageEventsOlderThan).toHaveBeenCalledTimes(1);
    expect(counts.fileUsageEvents).toBe(2);
    expect(repository.nullUserIpAgentOlderThan).toHaveBeenCalledTimes(1);
    expect(repository.nullSessionIpAgentOlderThan).toHaveBeenCalledTimes(1);
    expect(storageCleanup.processPending).toHaveBeenCalledTimes(1);
    expect(counts.storageCleanup).toBe(2);
    expect(counts.errors).toBe(2);
    expect(counts.userIpAgent).toBe(2);
    expect(counts.aiDesignerSessions).toBe(2);
    // Design versions of soft-deleted designs ride the same window.
    expect(repository.purgeSoftDeletedDesignVersions).toHaveBeenCalledTimes(1);
    expect(counts.softDeletedDesignVersions).toBe(2);
    // Blank-canvas purge: 24h-untouched rows that are still using the default/generated name.
    expect(repository.purgeBlankDesigns).toHaveBeenCalledTimes(1);
    expect(counts.blankDesigns).toBe(2);
  });

  it('runs queue-artifact retention independently of the general sweep', async () => {
    const fileService = makeFileService();
    const activity = new RetentionActivity(makeRepository(), fileService, makeStorageCleanup());

    await expect(activity.purgeMediaQueueArtifacts()).resolves.toBe(2);
    expect(fileService.purgeExpiredMediaQueueArtifacts).toHaveBeenCalledTimes(1);
  });

  it('is non-fatal: one prune throwing does not abort the rest', async () => {
    const repository = makeRepository();
    const fileService = makeFileService();
    vi.mocked(repository.deleteErrorsOlderThan).mockRejectedValue(new Error('boom'));
    const activity = new RetentionActivity(repository, fileService, makeStorageCleanup());

    const counts = await activity.runRetention();

    expect(counts.errors).toBe(-1); // failure marker
    expect(repository.deleteNotificationsOlderThan).toHaveBeenCalled(); // continued
    expect(counts.notifications).toBe(2);
  });

  it('only nulls multipart stragglers (state != completed)', async () => {
    const repository = makeRepository();
    const fileService = makeFileService();
    const activity = new RetentionActivity(repository, fileService, makeStorageCleanup());
    await activity.runRetention();

    const [cutoff] = vi.mocked(repository.deleteIncompleteMultipartUploadsOlderThan).mock.calls[0];
    expect(cutoff).toBeInstanceOf(Date);
  });

  it('honors a fractional soft-delete window instead of collapsing it to zero', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-12T12:00:00.000Z') });
    vi.stubEnv('SOFT_DELETE_RETENTION_DAYS', '0.5');
    const repository = makeRepository();
    const fileService = makeFileService();
    const activity = new RetentionActivity(repository, fileService, makeStorageCleanup());

    await activity.runRetention();

    // 0.5 days = 12 hours, not a current-time cutoff that purges rows deleted moments ago.
    const expected = '2026-12-12T00:00:00.000Z';
    for (const purge of [
      repository.purgeSoftDeletedPosts,
      fileService.purgeSoftDeletedFiles,
      repository.purgeSoftDeletedDesignVersions,
    ]) {
      const [cutoff] = vi.mocked(purge).mock.calls[0];
      expect(cutoff.toISOString()).toBe(expected);
      expect(cutoff.getTime()).toBeLessThan(Date.now());
    }
  });

  it('retains fractional windows above one day without truncating them', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-12T12:00:00.000Z') });
    vi.stubEnv('SOFT_DELETE_RETENTION_DAYS', '1.5');
    const repository = makeRepository();
    const activity = new RetentionActivity(repository, makeFileService(), makeStorageCleanup());

    await activity.runRetention();

    const [cutoff] = vi.mocked(repository.purgeSoftDeletedPosts).mock.calls[0];
    expect(cutoff.toISOString()).toBe('2026-12-11T00:00:00.000Z');
  });

  it('falls back to the default when a positive window is too small for a past cutoff', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-12T12:00:00.000Z') });
    // ~8.6e-5 ms: a positive day count, but Date would round the cutoff to "now".
    vi.stubEnv('SOFT_DELETE_RETENTION_DAYS', '0.000000001');
    const repository = makeRepository();
    const activity = new RetentionActivity(repository, makeFileService(), makeStorageCleanup());

    await activity.runRetention();

    const [cutoff] = vi.mocked(repository.purgeSoftDeletedPosts).mock.calls[0];
    expect(cutoff.toISOString()).toBe('2026-11-12T12:00:00.000Z');
  });

  it.each(['0', '-1', 'abc', 'Infinity', '1e20'])(
    'falls back to the default for an unusable retention value "%s"',
    async (raw) => {
      vi.useFakeTimers({ now: new Date('2026-12-12T12:00:00.000Z') });
      vi.stubEnv('SOFT_DELETE_RETENTION_DAYS', raw);
      const repository = makeRepository();
      const activity = new RetentionActivity(repository, makeFileService(), makeStorageCleanup());

      await activity.runRetention();

      const [cutoff] = vi.mocked(repository.purgeSoftDeletedPosts).mock.calls[0];
      expect(cutoff.toISOString()).toBe('2026-11-12T12:00:00.000Z');
    }
  );

  it('periodically reconciles missing file storage identities during the sweep', async () => {
    const repository = makeRepository();
    const fileService = makeFileService();
    const backfill = {
      reconcileFileStorageIdentityKeys: vi.fn().mockResolvedValue(3),
    };
    const activity = new RetentionActivity(
      repository,
      fileService,
      makeStorageCleanup(),
      backfill as any,
    );

    const counts = await activity.runRetention();

    expect(backfill.reconcileFileStorageIdentityKeys).toHaveBeenCalledTimes(1);
    expect(counts.fileStorageIdentities).toBe(3);
    expect(fileService.purgeSoftDeletedFiles).toHaveBeenCalledTimes(1);
  });

  it('keeps the retention sweep non-fatal when identity reconciliation fails', async () => {
    const repository = makeRepository();
    const fileService = makeFileService();
    const backfill = {
      reconcileFileStorageIdentityKeys: vi
        .fn()
        .mockRejectedValue(new Error('reconcile down')),
    };
    const activity = new RetentionActivity(
      repository,
      fileService,
      makeStorageCleanup(),
      backfill as any,
    );

    const counts = await activity.runRetention();

    expect(counts.fileStorageIdentities).toBe(-1);
    expect(fileService.purgeSoftDeletedFiles).toHaveBeenCalledTimes(1);
    expect(counts.softDeletedFiles).toBe(2);
  });
});

describe('Front C — org-data retention purge (90 dias)', () => {
  const now = new Date('2026-12-28T12:00:00Z');
  const endedLongAgo = {
    organizationId: 'org-old',
    cancelAt: new Date('2026-08-01T00:00:00Z'),
    currentPeriodEnd: new Date('2026-08-15T00:00:00Z'),
    deletedAt: null,
    gracePeriodEnd: null,
    isLifetime: false,
  };

  function makePurgeActivity(overrides: Record<string, any> = {}) {
    const repository: any = {
      ...makeRepository(),
      findOrgRetentionCandidates: vi.fn().mockResolvedValue([endedLongAgo]),
      subscriptionForOrgRetention: vi.fn().mockResolvedValue(endedLongAgo),
      activeLegalHoldOrgIds: vi.fn().mockResolvedValue(new Set()),
      auditOrgRetention: vi.fn().mockResolvedValue(undefined),
      ...overrides.repo,
    };
    const deletion: any = {
      deleteOrganization: vi.fn().mockResolvedValue({ id: 'org-old' }),
      ...overrides.deletion,
    };
    const activity = new RetentionActivity(
      repository,
      makeFileService(),
      makeStorageCleanup(),
      undefined,
      deletion,
    );
    return { activity, repository, deletion };
  }

  afterEach(() => {
    delete process.env.ORG_DATA_RETENTION_DRY_RUN;
    delete process.env.ORG_DATA_RETENTION_DAYS;
    delete process.env.ORG_DATA_RETENTION_MAX_PER_RUN;
  });

  it('purga org vencida via DeletionService e audita início/fim', async () => {
    const { activity, repository, deletion } = makePurgeActivity();
    const result = await activity.purgeExpiredOrganizations(now);
    expect(result).toMatchObject({ candidates: 1, purged: 1, held: 0, dryRun: false });
    expect(deletion.deleteOrganization).toHaveBeenCalledWith('org-old');
    const actions = repository.auditOrgRetention.mock.calls.map((c: any[]) => c[0]);
    expect(actions).toEqual([
      'organization.retention_purge_started',
      'organization.retention_purged',
    ]);
  });

  it('dry-run audita candidatos e não deleta nada', async () => {
    process.env.ORG_DATA_RETENTION_DRY_RUN = 'true';
    const { activity, repository, deletion } = makePurgeActivity();
    const result = await activity.purgeExpiredOrganizations(now);
    expect(result).toMatchObject({ candidates: 1, purged: 0, dryRun: true });
    expect(deletion.deleteOrganization).not.toHaveBeenCalled();
    expect(repository.auditOrgRetention.mock.calls[0][0]).toBe(
      'organization.retention_dry_run',
    );
  });

  it('legal hold ativo pula a org e audita a retenção', async () => {
    const { activity, repository, deletion } = makePurgeActivity({
      repo: {
        activeLegalHoldOrgIds: vi
          .fn()
          .mockResolvedValue(new Set(['org-old'])),
      },
    });
    const result = await activity.purgeExpiredOrganizations(now);
    expect(result).toMatchObject({ purged: 0, held: 1 });
    expect(deletion.deleteOrganization).not.toHaveBeenCalled();
    expect(repository.auditOrgRetention.mock.calls[0][0]).toBe(
      'organization.retention_held',
    );
  });

  it('reativação entre a varredura e o purge aborta aquela org', async () => {
    const { activity, deletion } = makePurgeActivity({
      repo: {
        subscriptionForOrgRetention: vi.fn().mockResolvedValue({
          ...endedLongAgo,
          cancelAt: null,
          currentPeriodEnd: new Date('2027-01-15T00:00:00Z'),
        }),
      },
    });
    const result = await activity.purgeExpiredOrganizations(now);
    expect(result).toMatchObject({ purged: 0, skipped: 1 });
    expect(deletion.deleteOrganization).not.toHaveBeenCalled();
  });

  it('janela menor que 90 dias via env é clampada para cima', async () => {
    process.env.ORG_DATA_RETENTION_DAYS = '1';
    const { activity, repository } = makePurgeActivity();
    await activity.purgeExpiredOrganizations(now);
    const cutoff = repository.findOrgRetentionCandidates.mock.calls[0][0];
    expect(now.getTime() - cutoff.getTime()).toBe(90 * 86_400_000);
  });

  it('falha ao checar legal holds aborta o passo (fail-closed, via _safe)', async () => {
    const { activity, deletion } = makePurgeActivity({
      repo: {
        activeLegalHoldOrgIds: vi
          .fn()
          .mockRejectedValue(new Error('LegalHold model unavailable')),
      },
    });
    await expect(activity.purgeExpiredOrganizations(now)).rejects.toThrow(
      'LegalHold',
    );
    expect(deletion.deleteOrganization).not.toHaveBeenCalled();
  });
});
