import { Injectable, Logger } from '@nestjs/common';
import { statfs } from 'fs/promises';
import { freemem, totalmem } from 'os';
import { randomUUID } from 'crypto';
import {
  buildAlertPayload, evaluateHealth, planAlertTransitions, structuredLog,
  type HealthSignals,
} from '@postmill-ai/helpers/organicat/privacy-observability';
import { PrismaService } from '@postmill-ai/nestjs-libraries/database/prisma/prisma.service';
import { safeFetch } from '@postmill-ai/nestjs-libraries/dtos/webhooks/safe.fetch';

/**
 * F9-06 observability: disk/memory/queue/job signals on top of the existing
 * liveness/readiness probes, alert state with dedupe/cooldown/resolution,
 * structured redacted logs and an OPTIONAL operator webhook
 * (ORGANICAT_ALERT_WEBHOOK_URL). No webhook configured = log-only alerts;
 * nothing is sent anywhere by default.
 */
@Injectable()
export class ObservabilityService {
  private readonly _logger = new Logger(ObservabilityService.name);
  constructor(private readonly _prisma: PrismaService) {}

  async signals(databaseOk: boolean, redisOk: boolean): Promise<HealthSignals> {
    const [diskUsedRatio, queue] = await Promise.all([
      this._diskRatio(),
      this._queueSignals(),
    ]);
    const total = totalmem();
    return {
      databaseOk,
      redisOk,
      diskUsedRatio,
      memoryUsedRatio: total > 0 ? 1 - freemem() / total : null,
      queueLagMinutes: queue.lagMinutes,
      failedJobsLastHour: queue.failedLastHour,
    };
  }

  private async _diskRatio(): Promise<number | null> {
    try {
      const stats = await statfs(process.env.ORGANICAT_DATA_DIR || process.cwd());
      const total = stats.blocks * stats.bsize;
      if (!total) return null;
      return 1 - (stats.bavail * stats.bsize) / total;
    } catch {
      return null; // unknown is not zero
    }
  }

  private async _queueSignals(): Promise<{ lagMinutes: number | null; failedLastHour: number | null }> {
    try {
      const now = Date.now();
      const [oldestRunning, failed] = await Promise.all([
        this._prisma.inngestFunctionRun.findFirst({
          where: { status: 'running' },
          orderBy: { startedAt: 'asc' },
          select: { startedAt: true },
        }),
        // One row per cron function (latest run): this counts functions whose
        // latest run failed within the hour, not individual job executions.
        this._prisma.inngestFunctionRun.count({
          where: { status: 'failed', updatedAt: { gte: new Date(now - 3_600_000) } },
        }),
      ]);
      return {
        lagMinutes: oldestRunning ? Math.max(0, (now - +oldestRunning.startedAt) / 60_000) : 0,
        failedLastHour: failed,
      };
    } catch {
      return { lagMinutes: null, failedLastHour: null };
    }
  }

  /**
   * Evaluate current signals, persist alert transitions and notify the
   * optional webhook on fire/renotify (after cooldown) and on resolution.
   * Returns the evaluation for the health endpoint. Never throws: health
   * reporting must not fail because alerting did.
   */
  async evaluateAndAlert(signals: HealthSignals, correlationId?: string) {
    const correlation = correlationId || randomUUID();
    const evaluation = evaluateHealth(signals);
    try {
      const model = (this._prisma as any).observabilityAlert;
      if (!model?.findMany) return { ...evaluation, correlationId: correlation, alerting: 'sem-tabela' as const };
      const firing = await model.findMany({
        where: { status: 'FIRING' },
        select: { dedupeKey: true, lastNotifiedAt: true, severity: true, event: true, message: true },
      });
      const now = new Date();
      const plan = planAlertTransitions({ current: evaluation.alerts, firing, now });
      const notify: Array<{ kind: 'disparado' | 'resolvido'; alert: any }> = [];
      for (const alert of [...plan.fire, ...plan.renotify]) {
        await model.upsert({
          where: { dedupeKey: alert.dedupeKey },
          create: {
            dedupeKey: alert.dedupeKey, severity: alert.severity, event: alert.event,
            message: alert.message, status: 'FIRING', correlationId: correlation,
            firstSeenAt: now, lastSeenAt: now, lastNotifiedAt: now,
          },
          update: {
            severity: alert.severity, message: alert.message, status: 'FIRING',
            correlationId: correlation, lastSeenAt: now, lastNotifiedAt: now, resolvedAt: null,
          },
        });
        notify.push({ kind: 'disparado', alert });
      }
      // Persisting alerts that are inside cooldown still refresh lastSeenAt.
      const notifiedKeys = new Set(notify.map((n) => n.alert.dedupeKey));
      for (const alert of evaluation.alerts) {
        if (notifiedKeys.has(alert.dedupeKey)) continue;
        await model.updateMany({
          where: { dedupeKey: alert.dedupeKey },
          data: { lastSeenAt: now, message: alert.message, severity: alert.severity },
        });
      }
      for (const key of plan.resolve) {
        const previous = firing.find((f: any) => f.dedupeKey === key);
        await model.updateMany({
          where: { dedupeKey: key },
          data: { status: 'RESOLVED', resolvedAt: now, lastSeenAt: now },
        });
        if (previous) {
          notify.push({
            kind: 'resolvido',
            alert: { dedupeKey: key, severity: previous.severity, event: previous.event, message: previous.message },
          });
        }
      }
      for (const item of notify) {
        const payload = buildAlertPayload({ kind: item.kind, alert: item.alert, correlationId: correlation, now });
        this._logger.warn(structuredLog({
          level: item.alert.severity === 'critico' ? 'error' : 'warn',
          event: `alerta.${item.kind}`, correlationId: correlation, fields: { ...payload },
        }));
        await this._sendWebhook(payload);
      }
      return { ...evaluation, correlationId: correlation, alerting: 'ativo' as const };
    } catch (err) {
      this._logger.warn(structuredLog({
        level: 'warn', event: 'observabilidade.alerta.falhou', correlationId: correlation,
        fields: { erro: (err as Error)?.message },
      }));
      return { ...evaluation, correlationId: correlation, alerting: 'falhou' as const };
    }
  }

  private async _sendWebhook(payload: Record<string, unknown>): Promise<void> {
    const url = process.env.ORGANICAT_ALERT_WEBHOOK_URL;
    if (!url) return; // optional hook: log-only by default
    try {
      // Operator-configured URL still goes through the SSRF-safe fetch; the
      // payload carries no secrets (built from redacted health signals).
      await safeFetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      } as any);
    } catch (err) {
      this._logger.warn(structuredLog({
        level: 'warn', event: 'observabilidade.webhook.falhou',
        fields: { erro: (err as Error)?.message },
      }));
    }
  }
}
