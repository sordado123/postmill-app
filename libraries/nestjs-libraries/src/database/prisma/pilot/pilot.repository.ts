import { ConflictException, Injectable, BadRequestException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { Prisma } from '@prisma/client';
import { PrismaRepository, PrismaTransaction } from '../prisma.service';
import { defaultPilotPolicy, pilotPolicySchema } from '@postmill-ai/helpers/organicat/pilot';

// Recovery constants (audit 2026-12-28, production/pilot H1-H5).
export const PILOT_LEASE_MS = 600000; // 10 min, renewed by heartbeat while a stage runs
export const PILOT_DISPATCH_MS = 180000; // tick dispatch claim: one dispatch per run/op per window
export const PILOT_MAX_ATTEMPTS = 40; // QUEUED stage attempts; WAIT_EXPORT polls do not count
export const PILOT_WAIT_EXPORT_MS = 6 * 3600000; // render wait deadline before BLOCKED + notice
const PILOT_PER_ORG_DISPATCH = 5; // fairness cap per org per tick (of 50 slots)

@Injectable()
export class PilotRepository {
  constructor(private db: PrismaRepository<'pilotPolicy' | 'pilotOperation' | 'pilotRun' | 'pilotEvent' | 'pilotSpend'>, private transaction: PrismaTransaction) {}
  private locked<T>(org: string, work: (tx: Prisma.TransactionClient) => Promise<T>) {
    return this.transaction.model.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "Organization" WHERE id=${org} FOR UPDATE`;
      return work(tx);
    }, { timeout: 15000 });
  }
  policies(org: string) { return this.db.model.pilotPolicy.findMany({ where: { organizationId: org }, take: 500 }); }
  // M3: gate context loads only the scope keys it resolves, not all 500.
  policiesByKeys(org: string, scopeKeys: string[]) { return this.db.model.pilotPolicy.findMany({ where: { organizationId: org, scopeKey: { in: scopeKeys } } }); }
  operation(org: string, id: string) { return this.db.model.pilotOperation.findFirst({ where: { id, organizationId: org } }); }
  run(org: string, id: string) { return this.db.model.pilotRun.findFirst({ where: { id, operation: { organizationId: org } }, include: { operation: true } }); }
  runSpends(runId: string) { return this.db.model.pilotSpend.findMany({ where: { runId }, orderBy: { createdAt: 'asc' } }); }
  workspace(org: string, brand: string) {
    return this.db.model.pilotOperation.findMany({ where: { organizationId: org, brandId: brand }, take: 30, orderBy: { updatedAt: 'desc' }, include: { runs: { take: 100, orderBy: { createdAt: 'desc' }, include: { spends: true } }, events: { take: 100, orderBy: { createdAt: 'desc' } } } });
  }
  async policy(org: string, scopeKey: string, revision: number, data: Prisma.InputJsonValue) {
    return this.locked(org, async tx => {
      const where = { organizationId: org, scopeKey }, row = await tx.pilotPolicy.findUnique({ where: { organizationId_scopeKey: where } });
      if ((row?.revision || 0) !== revision) throw new ConflictException('A política mudou. Recarregue.');
      if (!row && await tx.pilotPolicy.count({ where: { organizationId: org } }) >= 500) throw new BadRequestException('Limite de 500 políticas.');
      return tx.pilotPolicy.upsert({ where: { organizationId_scopeKey: where }, create: { ...where, data }, update: { data, revision: { increment: 1 } } });
    });
  }
  save(org: string, brand: string, user: string, data: Prisma.InputJsonValue, nextAt: Date, id?: string, revision = 0) {
    return this.locked(org, async tx => {
      if (!id) {
        if (await tx.pilotOperation.count({ where: { organizationId: org, brandId: brand } }) >= 30) throw new BadRequestException('Limite de 30 operações por marca.');
        return tx.pilotOperation.create({ data: { organizationId: org, brandId: brand, createdById: user, data, nextAt } });
      }
      const result = await tx.pilotOperation.updateMany({ where: { id, organizationId: org, brandId: brand, revision }, data: { data, enabled: false, simulatedHash: null, revision: { increment: 1 }, nextAt } });
      if (!result.count) throw new ConflictException('A operação mudou. Recarregue.');
      return tx.pilotOperation.findUniqueOrThrow({ where: { id } });
    });
  }
  setOperation(org: string, id: string, revision: number, data: Prisma.PilotOperationUpdateManyMutationInput) {
    return this.db.model.pilotOperation.updateMany({ where: { id, organizationId: org, revision }, data });
  }
  event(operationId: string, code: string, detail: Prisma.InputJsonValue, runId?: string, actorId?: string) {
    return this.db.model.pilotEvent.create({ data: { operationId, code, detail, runId, actorId } });
  }
  queue(org: string, operationId: string, revision: number, projects: { id: string; revision: number; briefId?: string; briefRevision?: number }[], scheduledAt: Date, origin: string) {
    return this.locked(org, async tx => {
      const op = await tx.pilotOperation.findFirst({ where: { id: operationId, organizationId: org, revision } });
      if (!op?.enabled) throw new ConflictException('A operação mudou ou foi pausada.');
      return tx.pilotRun.createMany({ data: projects.map(p => ({ operationId, operationRevision: revision, briefId: p.briefId, briefRevision: p.briefRevision, projectId: p.id.startsWith('strategy:') ? null : p.id, strategyKey: p.id.startsWith('strategy:') ? p.id : null, projectRevision: p.revision, scheduledAt, origin, config: op.data as Prisma.InputJsonValue })), skipDuplicates: true });
    });
  }
  // H2/H4: a stale RUNNING lease (heartbeat stopped) becomes UNCERTAIN with an
  // audit event instead of silently stranding; WAIT_EXPORT polls never consume
  // the attempts cap, and an exhausted QUEUED run becomes BLOCKED (visible,
  // resumable) instead of being skipped forever.
  async claim(org: string, id: string): Promise<{ run: Awaited<ReturnType<PilotRepository['run']>>; exhausted?: boolean; stale?: boolean }> {
    const now = new Date();
    const stale = await this.db.model.pilotRun.findFirst({ where: { id, operation: { organizationId: org }, status: 'RUNNING', leaseUntil: { lt: now } } });
    if (stale) {
      const marked = await this.db.model.pilotRun.updateMany({ where: { id, status: 'RUNNING', leaseUntil: stale.leaseUntil }, data: { status: 'UNCERTAIN', leaseUntil: null, leaseToken: null, dispatchUntil: null } });
      if (marked.count) await this.event(stale.operationId, 'OUTCOME_UNCERTAIN', { stage: stale.stage, reason: 'A concessão expirou sem sinal de vida; confira chamadas pagas e envios antes de retomar.' }, id).catch(() => undefined);
      return { run: null, stale: !!marked.count };
    }
    const current = await this.db.model.pilotRun.findFirst({ where: { id, operation: { organizationId: org } }, select: { status: true, attempts: true, nextAt: true } });
    if (!current || !['QUEUED', 'WAIT_EXPORT'].includes(current.status) || current.nextAt > now) return { run: null };
    if (current.status === 'QUEUED' && current.attempts >= PILOT_MAX_ATTEMPTS) {
      const blocked = await this.db.model.pilotRun.updateMany({ where: { id, status: 'QUEUED', attempts: current.attempts }, data: { status: 'BLOCKED', leaseUntil: null, leaseToken: null, dispatchUntil: null } });
      if (blocked.count) {
        const row = await this.run(org, id);
        if (row) await this.event(row.operationId, 'BLOCKED', { stage: row.stage, reason: 'Limite de tentativas atingido. Retome seletivamente com horário futuro.' }, id).catch(() => undefined);
      }
      return { run: null, exhausted: !!blocked.count };
    }
    const leaseToken = randomUUID();
    const claim = await this.db.model.pilotRun.updateMany({
      where: { id, operation: { organizationId: org }, status: current.status, nextAt: current.nextAt },
      data: { status: 'RUNNING', leaseUntil: new Date(Date.now() + PILOT_LEASE_MS), leaseToken, dispatchUntil: null, ...(current.status === 'QUEUED' ? { attempts: { increment: 1 } } : {}) },
    });
    return { run: claim.count ? await this.run(org, id) : null };
  }
  // H2: heartbeat keeps a legitimately long stage (AI review, artifact verify)
  // from being stale-marked UNCERTAIN by the next tick. Keyed by lease token,
  // so renewing never invalidates the worker's own saveClaimed.
  renewLease(id: string, leaseToken: string) {
    return this.db.model.pilotRun.updateMany({ where: { id, status: 'RUNNING', leaseToken }, data: { leaseUntil: new Date(Date.now() + PILOT_LEASE_MS) } });
  }
  async assertClaimed(org: string, id: string, leaseToken: string) {
    const run = await this.db.model.pilotRun.findFirst({ where: { id, status: 'RUNNING', leaseToken, leaseUntil: { gt: new Date() }, operation: { organizationId: org, enabled: true } } });
    if (!run) throw new ConflictException('Execução pausada ou sem concessão válida.');
  }
  async pauseRun(org: string, id: string) {
    return this.db.model.pilotRun.updateMany({ where: { id, operation: { organizationId: org }, status: { in: ['QUEUED', 'WAIT_EXPORT', 'RUNNING', 'REVIEW', 'BLOCKED'] } }, data: { status: 'PAUSED', leaseUntil: null, leaseToken: null, dispatchUntil: null } });
  }
  async saveClaimed(id: string, leaseToken: string, data: Prisma.PilotRunUncheckedUpdateManyInput) {
    const result = await this.db.model.pilotRun.updateMany({ where: { id, status: 'RUNNING', leaseToken }, data });
    if (!result.count) throw new ConflictException('A execução mudou de responsável ou foi interrompida.');
  }
  async decide(id: string, updatedAt: Date, data: Prisma.PilotRunUncheckedUpdateManyInput) {
    const result = await this.db.model.pilotRun.updateMany({ where: { id, updatedAt, status: { in: ['REVIEW', 'BLOCKED', 'UNCERTAIN'] } }, data });
    if (!result.count) throw new ConflictException('A execução mudou. Recarregue.');
  }
  saveRun(id: string, data: Prisma.PilotRunUpdateInput) { return this.db.model.pilotRun.update({ where: { id }, data }); }
  // M3: learning writes are conditional on the row version read, so a
  // concurrent apply() is never overwritten by a stale collect() copy.
  saveLearning(id: string, updatedAt: Date, learning: Prisma.InputJsonValue) {
    return this.db.model.pilotRun.updateMany({ where: { id, updatedAt }, data: { learning } });
  }
  // H2: UNCERTAIN is resumable after reconciliation (the service refuses while
  // an UNKNOWN / result-less SENT spend exists) and adopts the current
  // operation revision, with fingerprint/approval cleared and quality redone.
  async resume(org: string, id: string, scheduledAt: Date, stage: string, operationRevision: number) {
    const result = await this.db.model.pilotRun.updateMany({ where: { id, operation: { organizationId: org }, status: { in: ['PAUSED', 'REVIEW', 'BLOCKED', 'UNCERTAIN'] } }, data: { status: 'QUEUED', stage, operationRevision, approvedFingerprint: null, fingerprint: null, scheduledAt, attempts: 0, leaseUntil: null, leaseToken: null, waitDeadline: null, dispatchUntil: null, nextAt: new Date() } });
    if (!result.count) throw new ConflictException('A execução não pode ser retomada neste estado. Recarregue.');
    return { resumed: true };
  }
  // H2: explicit operator abandonment, the terminal exit for UNCERTAIN runs
  // that must not be retried. Spends keep counting until reconciled.
  async abandonRun(org: string, id: string) {
    return this.db.model.pilotRun.updateMany({ where: { id, operation: { organizationId: org }, status: { in: ['QUEUED', 'WAIT_EXPORT', 'PAUSED', 'REVIEW', 'BLOCKED', 'UNCERTAIN'] } }, data: { status: 'ABANDONED', leaseUntil: null, leaseToken: null, dispatchUntil: null } });
  }
  // H5: due work is claimed for dispatch (dispatchUntil) and selected
  // round-robin per organization, so the tick neither re-dispatches the same
  // rows every minute nor lets one org's backlog occupy every slot.
  async dueOperations(): Promise<{ id: string; organizationId: string; dispatchKey: string }[]> {
    const now = new Date(), until = new Date(Date.now() + PILOT_DISPATCH_MS);
    const rows = await this.db.$queryRaw<{ id: string; organizationId: string; dispatchUntil: Date | null }[]>`
      SELECT id, "organizationId", "dispatchUntil" FROM (
        SELECT id, "organizationId", "dispatchUntil", "nextAt",
               ROW_NUMBER() OVER (PARTITION BY "organizationId" ORDER BY "nextAt" ASC, id ASC) AS rn
        FROM "PilotOperation"
        WHERE enabled = true AND "nextAt" <= ${now} AND ("dispatchUntil" IS NULL OR "dispatchUntil" <= ${now})
      ) ranked WHERE rn <= ${PILOT_PER_ORG_DISPATCH} ORDER BY rn ASC, "nextAt" ASC LIMIT 50`;
    const claimed: { id: string; organizationId: string; dispatchKey: string }[] = [];
    for (const row of rows) {
      const result = await this.db.model.pilotOperation.updateMany({ where: { id: row.id, enabled: true, dispatchUntil: row.dispatchUntil }, data: { dispatchUntil: until } });
      if (result.count) claimed.push({ id: row.id, organizationId: row.organizationId, dispatchKey: 'OPERATION:' + row.id + ':' + until.toISOString() });
    }
    return claimed;
  }
  async dueRuns(): Promise<{ id: string; organizationId: string; dispatchKey: string }[]> {
    const now = new Date(), until = new Date(Date.now() + PILOT_DISPATCH_MS);
    const rows = await this.db.$queryRaw<{ id: string; organizationId: string; dispatchUntil: Date | null }[]>`
      SELECT id, "organizationId", "dispatchUntil" FROM (
        SELECT r.id, o."organizationId", r."dispatchUntil", r."nextAt",
               ROW_NUMBER() OVER (PARTITION BY o."organizationId" ORDER BY r."nextAt" ASC, r.id ASC) AS rn
        FROM "PilotRun" r JOIN "PilotOperation" o ON o.id = r."operationId"
        WHERE (r."dispatchUntil" IS NULL OR r."dispatchUntil" <= ${now})
          AND ((o.enabled = true AND r.status IN ('QUEUED', 'WAIT_EXPORT') AND r."nextAt" <= ${now})
               OR (r.status = 'RUNNING' AND r."leaseUntil" < ${now}))
      ) ranked WHERE rn <= ${PILOT_PER_ORG_DISPATCH} ORDER BY rn ASC, "nextAt" ASC LIMIT 50`;
    const claimed: { id: string; organizationId: string; dispatchKey: string }[] = [];
    for (const row of rows) {
      const result = await this.db.model.pilotRun.updateMany({ where: { id: row.id, dispatchUntil: row.dispatchUntil }, data: { dispatchUntil: until } });
      if (result.count) claimed.push({ id: row.id, organizationId: row.organizationId, dispatchKey: 'RUN:' + row.id + ':' + until.toISOString() });
    }
    return claimed;
  }
  learningRuns(org?: string) { return this.db.model.pilotRun.findMany({ where: { status: 'DONE', ...(org ? { operation: { organizationId: org } } : {}), createdAt: { gte: new Date(Date.now() - 9 * 86400000) } }, include: { operation: true }, take: 100, orderBy: { createdAt: 'desc' } }); }
  // H5: learning orgs rotate hourly instead of a global take-100 that the
  // busiest orgs can monopolize.
  async learningOrgs(): Promise<string[]> {
    const since = new Date(Date.now() - 9 * 86400000);
    const rows = await this.db.$queryRaw<{ organizationId: string }[]>`
      SELECT "organizationId" FROM (
        SELECT DISTINCT o."organizationId" AS "organizationId"
        FROM "PilotRun" r JOIN "PilotOperation" o ON o.id = r."operationId"
        WHERE r.status = 'DONE' AND r."createdAt" >= ${since}
      ) orgs ORDER BY md5("organizationId" || date_trunc('hour', now())::text) LIMIT 50`;
    return rows.map(r => r.organizationId);
  }
  async reserve(org: string, runId: string, key: string, scopeKeys: string[], tariff: Prisma.InputJsonValue, cents: number) {
    return this.locked(org, async tx => {
      const prior = await tx.pilotSpend.findUnique({ where: { runId_key: { runId, key } } });
      if (prior) { if (prior.result && ['SENT', 'SETTLED'].includes(prior.status)) return prior; throw new ConflictException('Chamada já reservada ou enviada. Concilie o resultado antes de repetir.'); }
      const run = await tx.pilotRun.findFirst({ where: { id: runId, status: 'RUNNING', leaseUntil: { gt: new Date() }, operation: { organizationId: org, enabled: true } } });
      if (!run) throw new ConflictException('Operação pausada.');
      const policies = await tx.pilotPolicy.findMany({ where: { organizationId: org, scopeKey: { in: scopeKeys } } });
      const orgPolicy = policies.find(p => p.scopeKey === 'ORG');
      const resolved = policies.map(p => ({ key: p.scopeKey, data: pilotPolicySchema.parse(p.data) }));
      if (!orgPolicy) resolved.push({ key: 'ORG', data: defaultPilotPolicy });
      const now = new Date(), day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())), month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
      // Aggregate in SQL (audit pilot M3) instead of loading every
      // non-RELEASED spend of the org into JS under the org lock — that made
      // each paid call slower as history grew and serialized every other
      // org-locked write behind it. Semantics are identical to the old
      // in-JS reduce: unsettled spends (SENT/UNKNOWN/RESERVED) always count
      // at actual ?? reserved; SETTLED counts only when settledAt is inside
      // the window (settled before the month, or with no settledAt, counts
      // for neither window and is pruned in WHERE). One row per scope key.
      const policyKeys = resolved.map(p => p.key);
      const totals = await tx.$queryRaw<{ key: string; daily: bigint | number; monthly: bigint | number }[]>`
        SELECT k AS key,
          COALESCE(SUM(CASE WHEN s.status <> 'SETTLED' OR s."settledAt" >= ${day}
            THEN COALESCE(s."actualCents", s."reservedCents") ELSE 0 END), 0) AS daily,
          COALESCE(SUM(CASE WHEN s.status <> 'SETTLED' OR s."settledAt" >= ${month}
            THEN COALESCE(s."actualCents", s."reservedCents") ELSE 0 END), 0) AS monthly
        FROM "PilotSpend" s, unnest(s."scopeKeys") AS k
        WHERE s."organizationId" = ${org} AND s.status <> 'RELEASED'
          AND (s.status <> 'SETTLED' OR s."settledAt" >= ${month})
          AND k IN (${Prisma.join(policyKeys)})
        GROUP BY k`;
      const byKey = new Map(totals.map(t => [t.key, { daily: Number(t.daily), monthly: Number(t.monthly) }]));
      for (const policy of resolved) {
        if (policy.data.paused || policy.data.mode === 'MANUAL') throw new ConflictException('A política impede chamadas pagas.');
        const total = byKey.get(policy.key) ?? { daily: 0, monthly: 0 };
        if (policy.key === 'ORG' && (policy.data.dailyCents === null || policy.data.monthlyCents === null)) throw new ConflictException('Defina os tetos financeiros da organização.');
        if (policy.data.dailyCents !== null && total.daily + cents > policy.data.dailyCents || policy.data.monthlyCents !== null && total.monthly + cents > policy.data.monthlyCents) throw new ConflictException('Verba insuficiente, incluindo reservas e resultados incertos.');
      }
      return tx.pilotSpend.create({ data: { organizationId: org, runId, key, scopeKeys, tariff, reservedCents: cents, status: 'SENT' } });
    });
  }
  // H1: spend transitions are conditional on SENT, so a reconciled row can
  // never be silently overwritten by a late completion/failure write. A lost
  // transition returns count 0 for the caller to audit.
  completeSpend(id: string, result: Prisma.InputJsonValue) { return this.db.model.pilotSpend.updateMany({ where: { id, status: 'SENT' }, data: { result } }); }
  spendStatus(id: string, status: string) { return this.db.model.pilotSpend.updateMany({ where: { id, status: 'SENT' }, data: { status } }); }
  spends(org: string) { return this.db.model.pilotSpend.findMany({ where: { organizationId: org }, orderBy: { createdAt: 'desc' }, take: 500 }); }
  async experiment(org: string, operationId: string, revision: number, runId: string, token: string, config: Prisma.InputJsonValue, learning: Prisma.InputJsonValue, actor: string, revert: boolean) {
    return this.locked(org, async tx => {
      const op = await tx.pilotOperation.findFirst({ where: { id: operationId, organizationId: org, revision, createdById: actor } });
      if (!op || (revert ? op.activeTest !== token : op.activeTest !== null)) throw new ConflictException('Existe outro experimento ativo ou a operação mudou.');
      const run = await tx.pilotRun.findFirst({ where: { id: runId, operationId } });
      if (!run) throw new ConflictException('Execução indisponível.');
      await tx.pilotOperation.update({ where: { id: operationId }, data: { data: config, enabled: false, simulatedHash: null, activeTest: revert ? null : token, revision: { increment: 1 } } });
      await tx.pilotRun.update({ where: { id: runId }, data: { learning } });
      await tx.pilotEvent.create({ data: { operationId, runId, actorId: actor, code: revert ? 'EXPERIMENT_REVERTED' : 'EXPERIMENT_APPLIED', detail: { variable: 'hour', token, affectsFutureOnly: true } } });
      return { changed: true, activationRequired: true };
    });
  }
  async reconcile(org: string, id: string, cents: number, receipt: string, note: string, user: string, notCharged: boolean) {
    return this.locked(org, async tx => {
      const spend = await tx.pilotSpend.findFirst({ where: { id, organizationId: org, status: { in: ['SENT', 'UNKNOWN', 'RESERVED'] } }, include: { run: true } });
      if (!spend) throw new ConflictException('Reserva já conciliada ou indisponível.');
      // H1: a SENT spend with no result whose run still holds a live lease is
      // a paid call in flight; reconciling it now would free budget while the
      // provider may still charge. It becomes reconcilable once the result is
      // recorded, the call fails (UNKNOWN), or the lease expires.
      if (spend.status === 'SENT' && !spend.result && spend.run.status === 'RUNNING' && spend.run.leaseUntil && spend.run.leaseUntil > new Date()) {
        throw new ConflictException('Chamada paga em andamento. Aguarde o resultado ou a expiração da concessão antes de conciliar.');
      }
      if (!cents && !notCharged) throw new BadRequestException('Zero exige confirmação explícita de ausência de cobrança.');
      const updated = await tx.pilotSpend.updateMany({ where: { id, status: spend.status }, data: { status: notCharged ? 'RELEASED' : 'SETTLED', actualCents: cents, receipt, note, reconciledById: user, settledAt: new Date() } });
      if (!updated.count) throw new ConflictException('Reserva já conciliada ou indisponível.');
      const result = await tx.pilotSpend.findUniqueOrThrow({ where: { id } });
      if (cents > spend.reservedCents) {
        const current = await tx.pilotPolicy.findUnique({ where: { organizationId_scopeKey: { organizationId: org, scopeKey: 'ORG' } } });
        const policy = { ...defaultPilotPolicy, ...pilotPolicySchema.parse(current?.data || defaultPilotPolicy), paused: true };
        await tx.pilotPolicy.upsert({ where: { organizationId_scopeKey: { organizationId: org, scopeKey: 'ORG' } }, create: { organizationId: org, scopeKey: 'ORG', data: policy }, update: { data: policy, revision: { increment: 1 } } });
      }
      await tx.pilotEvent.create({ data: { operationId: spend.run.operationId, runId: spend.runId, actorId: user, code: 'SPEND_RECONCILED', detail: { cents, receipt, note, notCharged, overrun: cents > spend.reservedCents } } });
      return result;
    });
  }
}
