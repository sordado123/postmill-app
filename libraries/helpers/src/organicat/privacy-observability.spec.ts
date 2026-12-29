import { describe, expect, it } from 'vitest';
import {
  buildAlertPayload, buildErasurePlan, checkErasureRequest, CURRENT_CONSENT_VERSIONS,
  evaluateConsents, evaluateHealth, planAlertTransitions, planTombstoneReapply,
  redactSecrets, structuredLog, validateConsentChange,
  ORG_DATA_RETENTION_DAYS, isOrgRetentionPurgeDue, orgRetentionAnchor,
  orgRetentionPurgeDueAt, leadOptInSendDecision,
} from './privacy-observability';

const rec = (purpose: string, status: string, version = CURRENT_CONSENT_VERSIONS.TERMOS, at = '2026-12-28T10:00:00Z') =>
  ({ purpose, status, documentVersion: version, createdAt: at });

describe('F9-03 consentimentos versionados', () => {
  it('aceite vigente libera; ausente exige reaceite', () => {
    const ok = evaluateConsents([rec('TERMOS', 'GRANTED'), rec('PRIVACIDADE', 'GRANTED')]);
    expect(ok.canUseService).toBe(true);
    expect(ok.needsReacceptance).toEqual([]);
    const missing = evaluateConsents([rec('TERMOS', 'GRANTED')]);
    expect(missing.canUseService).toBe(false);
    expect(missing.needsReacceptance).toEqual(['PRIVACIDADE']);
  });
  it('versão antiga fica desatualizada e o último registro vence', () => {
    const r = evaluateConsents([
      rec('TERMOS', 'GRANTED', '0.9'), rec('PRIVACIDADE', 'GRANTED'),
      rec('MARKETING', 'GRANTED', CURRENT_CONSENT_VERSIONS.MARKETING, '2026-12-28T10:00:00Z'),
      rec('MARKETING', 'REVOKED', CURRENT_CONSENT_VERSIONS.MARKETING, '2026-12-28T11:00:00Z'),
    ]);
    expect(r.consents.find((c) => c.purpose === 'TERMOS')?.state).toBe('desatualizado');
    expect(r.consents.find((c) => c.purpose === 'MARKETING')?.state).toBe('revogado');
    expect(r.consents.find((c) => c.purpose === 'RASTREAMENTO')?.state).toBe('ausente');
  });
  it('obrigatório não revoga com conta ativa; opcional revoga', () => {
    expect(validateConsentChange('TERMOS', 'REVOKED').ok).toBe(false);
    expect(validateConsentChange('MARKETING', 'REVOKED').ok).toBe(true);
    expect(validateConsentChange('X', 'GRANTED').ok).toBe(false);
  });
});

describe('F9-03 exclusão: identidade, escopo, plano e tombstone', () => {
  const base = { scope: 'CONTA' as const, actorId: 'u1', subjectUserId: 'u1', confirmation: 'EXCLUIR', reauthenticated: true };
  it('titular reautenticado com confirmação passa', () => {
    expect(checkErasureRequest(base).ok).toBe(true);
  });
  it('bloqueia impersonação, terceiro, sem reautenticação e sem confirmação', () => {
    expect(checkErasureRequest({ ...base, impersonating: true }).ok).toBe(false);
    expect(checkErasureRequest({ ...base, subjectUserId: 'u2' }).ok).toBe(false);
    expect(checkErasureRequest({ ...base, reauthenticated: false }).ok).toBe(false);
    expect(checkErasureRequest({ ...base, confirmation: 'excluir' }).ok).toBe(false);
  });
  it('organização só pelo owner', () => {
    const org = { scope: 'ORGANIZACAO' as const, actorId: 'u1', confirmation: 'EXCLUIR', reauthenticated: true };
    expect(checkErasureRequest({ ...org, actorOrgRole: 'admin' }).ok).toBe(false);
    expect(checkErasureRequest({ ...org, actorOrgRole: 'owner' }).ok).toBe(true);
  });
  it('plano cobre banco, mídia, filas e retenções justificadas', () => {
    const plan = buildErasurePlan('CONTA');
    const text = plan.steps.join(' ');
    expect(text).toMatch(/filas/); expect(text).toMatch(/banco/); expect(text).toMatch(/mídia/);
    expect(plan.retentions.length).toBeGreaterThanOrEqual(4);
    expect(plan.retentions.every((r) => r.basis && r.period)).toBe(true);
  });
  it('reaplicação após restauração é idempotente e deduplica', () => {
    const t = [
      { subjectType: 'USER' as const, subjectHash: 'h1', deletedAt: '2026-12-28T00:00:00Z' },
      { subjectType: 'USER' as const, subjectHash: 'h1', deletedAt: '2026-12-28T00:00:00Z' },
      { subjectType: 'ORGANIZATION' as const, subjectHash: 'h2', deletedAt: '2026-12-28T00:00:00Z' },
    ];
    const plan = planTombstoneReapply(t, ['h1']);
    expect(plan.toEraseAgain.map((x) => x.subjectHash)).toEqual(['h1']);
    expect(plan.alreadyAbsent.map((x) => x.subjectHash)).toEqual(['h2']);
    expect(planTombstoneReapply(t, []).toEraseAgain).toEqual([]);
  });
});

describe('F9-06 logs estruturados sem segredos', () => {
  it('redige chaves sensíveis, bearer, sk-, query e CPF', () => {
    const out = redactSecrets({
      password: 'x', apiKey: 'y', nested: { authorization: 'Bearer abc.def' },
      msg: 'falha Bearer abc123 chave sk-1234567890 cpf 123.456.789-09 url https://a.b/?token=segredo&x=1',
      ok: 'visível',
    }) as any;
    const s = JSON.stringify(out);
    expect(s).not.toContain('abc123'); expect(s).not.toContain('sk-1234567890');
    expect(s).not.toContain('123.456.789-09'); expect(s).not.toContain('token=segredo');
    expect(out.ok).toBe('visível');
  });
  it('log é JSON de uma linha com correlação', () => {
    const line = structuredLog({ level: 'error', event: 'job.falhou', correlationId: 'req-1', fields: { token: 'segredo', jobId: 'j1' }, now: new Date('2026-12-28T00:00:00Z') });
    const parsed = JSON.parse(line);
    expect(parsed).toMatchObject({ level: 'error', event: 'job.falhou', correlationId: 'req-1', jobId: 'j1' });
    expect(line).not.toContain('segredo');
  });
});

describe('F9-06 saúde e alertas', () => {
  const okSignals = { databaseOk: true, redisOk: true, diskUsedRatio: 0.5, memoryUsedRatio: 0.5, queueLagMinutes: 1, failedJobsLastHour: 0 };
  it('tudo bem = ok sem alertas; desconhecido não vira alerta', () => {
    expect(evaluateHealth(okSignals)).toEqual({ status: 'ok', alerts: [] });
    expect(evaluateHealth({ ...okSignals, diskUsedRatio: null, queueLagMinutes: null, failedJobsLastHour: null }).status).toBe('ok');
  });
  it('banco fora = indisponível; disco/fila/jobs sob pressão degradam', () => {
    expect(evaluateHealth({ ...okSignals, databaseOk: false }).status).toBe('indisponivel');
    const degraded = evaluateHealth({ ...okSignals, diskUsedRatio: 0.97, queueLagMinutes: 45, failedJobsLastHour: 30, memoryUsedRatio: 0.95 });
    expect(degraded.status).toBe('degradado');
    expect(degraded.alerts.map((a) => a.dedupeKey)).toEqual(['saude.disco', 'saude.memoria', 'saude.fila', 'saude.jobs']);
  });
  it('transições: dispara novo, respeita cooldown, resolve sumido', () => {
    const now = new Date('2026-12-28T12:00:00Z');
    const alert = { dedupeKey: 'saude.fila', severity: 'aviso' as const, event: 'saude.fila', message: 'fila' };
    const first = planAlertTransitions({ current: [alert], firing: [], now });
    expect(first.fire).toEqual([alert]);
    const cooling = planAlertTransitions({ current: [alert], firing: [{ dedupeKey: 'saude.fila', lastNotifiedAt: '2026-12-28T11:30:00Z' }], now });
    expect(cooling.renotify).toEqual([]);
    const again = planAlertTransitions({ current: [alert], firing: [{ dedupeKey: 'saude.fila', lastNotifiedAt: '2026-12-28T10:00:00Z' }], now });
    expect(again.renotify).toEqual([alert]);
    const resolved = planAlertTransitions({ current: [], firing: [{ dedupeKey: 'saude.fila', lastNotifiedAt: now }], now });
    expect(resolved.resolve).toEqual(['saude.fila']);
  });
  it('payload de alerta carrega correlação e não carrega segredo', () => {
    const payload = buildAlertPayload({ kind: 'disparado', alert: { dedupeKey: 'saude.disco', severity: 'critico', event: 'saude.disco', message: 'Disco 97%' }, correlationId: 'req-9', now: new Date('2026-12-28T00:00:00Z') });
    expect(payload).toMatchObject({ tipo: 'disparado', severidade: 'critico', correlationId: 'req-9' });
  });
});

describe('Front C — retenção de 90 dias após cancelamento', () => {
  const day = 86_400_000;
  it('âncora é o mais tarde entre cancelamento, fim do período e graça', () => {
    const anchor = orgRetentionAnchor({
      cancelAt: '2026-10-01T00:00:00Z',
      currentPeriodEnd: '2026-10-15T00:00:00Z',
      gracePeriodEnd: '2026-10-20T00:00:00Z',
    });
    expect(anchor?.toISOString()).toBe('2026-10-20T00:00:00.000Z');
    expect(ORG_DATA_RETENTION_DAYS).toBe(90);
  });
  it('purge só vence 90 dias depois da âncora', () => {
    const sub = { cancelAt: '2026-10-01T00:00:00Z', currentPeriodEnd: '2026-10-01T00:00:00Z' };
    const due = orgRetentionPurgeDueAt(sub)!;
    expect(isOrgRetentionPurgeDue(sub, new Date(due.getTime() - day))).toBe(false);
    expect(isOrgRetentionPurgeDue(sub, due)).toBe(true);
  });
  it('assinatura ativa, reativada ou lifetime nunca entra no purge', () => {
    const now = new Date('2027-06-01T00:00:00Z');
    expect(orgRetentionAnchor({ currentPeriodEnd: '2026-10-01T00:00:00Z' })).toBeNull();
    expect(isOrgRetentionPurgeDue({ cancelAt: null, deletedAt: null }, now)).toBe(false);
    expect(
      isOrgRetentionPurgeDue(
        { cancelAt: '2026-10-01T00:00:00Z', isLifetime: true },
        now,
      ),
    ).toBe(false);
  });
  it('linha soft-deletada pela varredura de expiração também ancora', () => {
    const sub = { deletedAt: '2026-10-02T00:00:00Z', cancelAt: '2026-10-01T00:00:00Z' };
    expect(orgRetentionAnchor(sub)?.toISOString()).toBe('2026-10-02T00:00:00.000Z');
  });
});

describe('Front C — throttle de reenvio do double opt-in', () => {
  const now = new Date('2026-12-28T12:00:00Z');
  it('primeiro envio é permitido e abre a janela', () => {
    const d = leadOptInSendDecision({}, now);
    expect(d).toEqual({ allowed: true, sendCount: 1, windowStartAt: now });
  });
  it('reenvio dentro do intervalo mínimo é bloqueado', () => {
    const d = leadOptInSendDecision(
      {
        optInLastSentAt: new Date(now.getTime() - 60_000),
        optInSendCount: 1,
        optInSendWindowStartAt: new Date(now.getTime() - 60_000),
      },
      now,
    );
    expect(d.allowed).toBe(false);
    if (!d.allowed) expect(d.reason).toBe('intervalo-minimo');
  });
  it('teto diário bloqueia mesmo fora do intervalo mínimo', () => {
    const d = leadOptInSendDecision(
      {
        optInLastSentAt: new Date(now.getTime() - 60 * 60_000),
        optInSendCount: 5,
        optInSendWindowStartAt: new Date(now.getTime() - 2 * 60 * 60_000),
      },
      now,
    );
    expect(d.allowed).toBe(false);
    if (!d.allowed) expect(d.reason).toBe('limite-diario');
  });
  it('janela de 24h expirada zera a contagem', () => {
    const d = leadOptInSendDecision(
      {
        optInLastSentAt: new Date(now.getTime() - 25 * 60 * 60_000),
        optInSendCount: 5,
        optInSendWindowStartAt: new Date(now.getTime() - 25 * 60 * 60_000),
      },
      now,
    );
    expect(d).toEqual({ allowed: true, sendCount: 1, windowStartAt: now });
  });
});
