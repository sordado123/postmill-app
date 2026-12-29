// Organicat Phase 9 slice B core (F9-03 privacy + F9-06 observability).
// Pure and deterministic: consent versioning, erasure scope/plan, tombstone
// reapplication planning, secret redaction, structured logs and health/alert
// evaluation. Persistence, hashing and webhook delivery live in the service
// layer; nothing here touches the network or real keys.

// ---------------------------------------------------------------------------
// F9-03 · Versioned consents (LGPD)
// ---------------------------------------------------------------------------

export const consentPurposes = ['TERMOS', 'PRIVACIDADE', 'MARKETING', 'RASTREAMENTO'] as const;
export type ConsentPurpose = (typeof consentPurposes)[number];
export type ConsentStatusValue = 'GRANTED' | 'REVOKED';

// Current document version per purpose. Bump on material change: older
// grants become "desatualizado" and require re-acceptance. Draft legal texts
// live in organicat/legal/ (RASCUNHO, pending legal review by João).
export const CURRENT_CONSENT_VERSIONS: Record<ConsentPurpose, string> = {
  TERMOS: '2026-12-28.1',
  PRIVACIDADE: '2026-12-28.1',
  MARKETING: '2026-12-28.1',
  RASTREAMENTO: '2026-12-28.1',
};

// Required purposes are a condition of using the account: they cannot be
// revoked while the account exists (the path is account erasure). Optional
// purposes can be granted/revoked freely and revocation must stop the use.
export const REQUIRED_CONSENT_PURPOSES: ConsentPurpose[] = ['TERMOS', 'PRIVACIDADE'];

export interface ConsentRecordLike {
  purpose: string;
  documentVersion: string;
  status: string;
  createdAt: string | Date;
}

export type ConsentState = 'vigente' | 'desatualizado' | 'revogado' | 'ausente';

export interface ConsentEvaluation {
  purpose: ConsentPurpose;
  required: boolean;
  currentVersion: string;
  state: ConsentState;
  acceptedVersion: string | null;
  lastRecordAt: string | null;
}

export function evaluateConsents(records: ConsentRecordLike[]): {
  consents: ConsentEvaluation[];
  needsReacceptance: ConsentPurpose[];
  canUseService: boolean;
} {
  const consents = consentPurposes.map((purpose) => {
    const mine = records
      .filter((r) => r.purpose === purpose)
      .sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt));
    const last = mine[mine.length - 1];
    const currentVersion = CURRENT_CONSENT_VERSIONS[purpose];
    let state: ConsentState = 'ausente';
    if (last?.status === 'REVOKED') state = 'revogado';
    else if (last?.status === 'GRANTED') {
      state = last.documentVersion === currentVersion ? 'vigente' : 'desatualizado';
    }
    return {
      purpose,
      required: REQUIRED_CONSENT_PURPOSES.includes(purpose),
      currentVersion,
      state,
      acceptedVersion: last?.status === 'GRANTED' ? last.documentVersion : null,
      lastRecordAt: last ? new Date(last.createdAt).toISOString() : null,
    } satisfies ConsentEvaluation;
  });
  const needsReacceptance = consents
    .filter((c) => c.required && c.state !== 'vigente')
    .map((c) => c.purpose);
  return { consents, needsReacceptance, canUseService: needsReacceptance.length === 0 };
}

export function validateConsentChange(
  purpose: string,
  status: string
): { ok: true; purpose: ConsentPurpose; status: ConsentStatusValue } | { ok: false; error: string } {
  if (!consentPurposes.includes(purpose as ConsentPurpose)) {
    return { ok: false, error: 'Finalidade de consentimento desconhecida.' };
  }
  if (status !== 'GRANTED' && status !== 'REVOKED') {
    return { ok: false, error: 'Estado de consentimento inválido.' };
  }
  if (status === 'REVOKED' && REQUIRED_CONSENT_PURPOSES.includes(purpose as ConsentPurpose)) {
    return {
      ok: false,
      error:
        'Termos e privacidade são condição de uso da conta e não podem ser revogados com a conta ativa; para encerrar, solicite a exclusão da conta.',
    };
  }
  return { ok: true, purpose: purpose as ConsentPurpose, status };
}

// ---------------------------------------------------------------------------
// F9-03 · Erasure: identity/scope, plan, retentions, tombstones
// ---------------------------------------------------------------------------

export type ErasureScope = 'CONTA' | 'ORGANIZACAO';
export const ERASURE_CONFIRMATION = 'EXCLUIR';

export interface ErasureRequestCheck {
  scope: ErasureScope;
  actorId: string;
  subjectUserId?: string;
  /** Role key of the actor inside the target organization, when scope is ORGANIZACAO. */
  actorOrgRole?: string | null;
  /** True when a super-admin is impersonating another user. */
  impersonating?: boolean;
  confirmation?: string;
  /** Step-up re-authentication (password or equivalent) done recently. */
  reauthenticated?: boolean;
}

export function checkErasureRequest(
  input: ErasureRequestCheck
): { ok: true } | { ok: false; error: string } {
  if (input.impersonating) {
    return { ok: false, error: 'Exclusão não é permitida durante impersonação; encerre a impersonação antes.' };
  }
  if (input.confirmation !== ERASURE_CONFIRMATION) {
    return { ok: false, error: `Confirmação inválida: digite ${ERASURE_CONFIRMATION} para confirmar a exclusão.` };
  }
  if (!input.reauthenticated) {
    return { ok: false, error: 'Confirme sua identidade novamente (senha) antes de excluir.' };
  }
  if (input.scope === 'CONTA') {
    if (!input.subjectUserId || input.subjectUserId !== input.actorId) {
      return { ok: false, error: 'Só o próprio titular pode excluir a conta.' };
    }
  } else if (input.actorOrgRole !== 'owner') {
    return { ok: false, error: 'Só o proprietário (owner) da organização pode excluí-la.' };
  }
  return { ok: true };
}

// Justified retentions: what survives erasure, why, and for how long. Anything
// not listed here must be erased from database, media storage and queues.
export interface RetentionRule {
  item: string;
  basis: string;
  period: string;
  containsPersonalData: boolean;
}
export const ERASURE_RETENTIONS: RetentionRule[] = [
  {
    item: 'Tombstone de exclusão (hash do titular/organização, sem PII)',
    basis: 'Prova da exclusão e reaplicação após restauração de backup (LGPD art. 16, I/IV)',
    period: 'Enquanto existirem backups anteriores à exclusão; revisão anual',
    containsPersonalData: false,
  },
  {
    item: 'Registros fiscais/financeiros de cobrança (notas, comprovantes de pagamento)',
    basis: 'Obrigação legal/fiscal e exercício regular de direitos (LGPD art. 16, I)',
    period: 'Prazo legal aplicável (a confirmar na revisão jurídica); acesso restrito',
    containsPersonalData: true,
  },
  {
    item: 'Hash antiabuso de trial (sem e-mail/IP em claro)',
    basis: 'Prevenção a fraude/abuso de período gratuito (legítimo interesse)',
    period: 'Enquanto o programa de trial existir; revisão anual',
    containsPersonalData: false,
  },
  {
    item: 'Logs de segurança/auditoria sem conteúdo pessoal',
    basis: 'Segurança e responsabilização (LGPD art. 16, I/IV)',
    period: '180 dias, salvo investigação em curso',
    containsPersonalData: false,
  },
  {
    item: 'Dados da organização após cancelamento da assinatura (janela de retorno/exportação)',
    basis: 'Execução do contrato e exercício regular de direitos (LGPD art. 16, I); decisão de 2026-12-28',
    period: '90 dias após o cancelamento/fim do período pago (o que ocorrer por último, incluída a carência); depois exclusão automática, salvo legal hold ativo',
    containsPersonalData: true,
  },
  {
    item: 'Backups cifrados anteriores à exclusão',
    basis: 'Continuidade operacional; exclusão reaplicada via tombstone ao restaurar',
    period: 'Rotação máxima de 35 dias; nunca usados para outra finalidade',
    containsPersonalData: true,
  },
];

export function buildErasurePlan(scope: ErasureScope) {
  return {
    scope,
    steps: [
      'Verificar identidade (reautenticação) e escopo (titular ou owner; sem impersonação)',
      'Gravar tombstone (hash) antes de apagar, para reaplicação após restauração',
      'Cancelar assinatura no provedor de pagamento e revogar sessões/chaves de API/OAuth',
      'Excluir filas e jobs pendentes do escopo (publicações agendadas, digest, mídia)',
      'Excluir linhas do banco em ordem filho→pai (inclui marcas, CRM, vendas, piloto, produção e pesquisa via cascata da organização)',
      'Excluir objetos de mídia/armazenamento e arquivos de exportação temporários após o commit',
      'Manter apenas as retenções justificadas listadas, sem PII além do exigido',
      'Registrar auditoria sem conteúdo pessoal e confirmar ao titular',
    ],
    retentions: ERASURE_RETENTIONS,
  };
}

export interface TombstoneLike {
  subjectType: 'USER' | 'ORGANIZATION';
  subjectHash: string;
  deletedAt: string | Date;
}

/**
 * Plan reapplication after a backup restore: given the tombstone list kept
 * OUTSIDE the backup and the hashes of subjects present in the restored
 * database, decide what must be erased again. Idempotent: subjects already
 * absent are reported, never an error.
 */
export function planTombstoneReapply(
  tombstones: TombstoneLike[],
  presentSubjectHashes: string[]
): { toEraseAgain: TombstoneLike[]; alreadyAbsent: TombstoneLike[] } {
  const present = new Set(presentSubjectHashes);
  const seen = new Set<string>();
  const toEraseAgain: TombstoneLike[] = [];
  const alreadyAbsent: TombstoneLike[] = [];
  for (const t of tombstones) {
    const key = `${t.subjectType}:${t.subjectHash}`;
    if (seen.has(key)) continue;
    seen.add(key);
    (present.has(t.subjectHash) ? toEraseAgain : alreadyAbsent).push(t);
  }
  return { toEraseAgain, alreadyAbsent };
}

// ---------------------------------------------------------------------------
// F9-06 · Structured logs without secrets + correlation
// ---------------------------------------------------------------------------

const SECRET_KEY = /(pass(word)?|secret|token|api[_-]?key|authorization|cookie|credential|private[_-]?key|cpf|cnpj|card|session)/i;
const SECRET_VALUE_PATTERNS: Array<[RegExp, string]> = [
  [/Bearer\s+[A-Za-z0-9._\-+/=]+/gi, 'Bearer [redigido]'],
  [/\bsk-[A-Za-z0-9\-_]{8,}\b/g, '[redigido]'],
  [/\bAKIA[0-9A-Z]{16}\b/g, '[redigido]'],
  [/([?&](?:token|key|secret|password|api_key)=)[^&\s]+/gi, '$1[redigido]'],
  [/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, '[cpf redigido]'],
];

export function redactSecrets(value: unknown, depth = 0): unknown {
  if (depth > 6) return '[profundidade excedida]';
  if (typeof value === 'string') {
    return SECRET_VALUE_PATTERNS.reduce((acc, [re, sub]) => acc.replace(re, sub), value);
  }
  if (Array.isArray(value)) return value.map((v) => redactSecrets(v, depth + 1));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SECRET_KEY.test(k) ? '[redigido]' : redactSecrets(v, depth + 1);
    }
    return out;
  }
  return value;
}

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';
export function structuredLog(input: {
  level: LogLevel;
  event: string;
  correlationId?: string;
  fields?: Record<string, unknown>;
  now?: Date;
}): string {
  return JSON.stringify({
    ts: (input.now ?? new Date()).toISOString(),
    level: input.level,
    event: input.event,
    ...(input.correlationId ? { correlationId: input.correlationId } : {}),
    ...(redactSecrets(input.fields ?? {}) as Record<string, unknown>),
  });
}

// ---------------------------------------------------------------------------
// F9-06 · Health evaluation + alerts (dedupe/cooldown/resolution)
// ---------------------------------------------------------------------------

export interface HealthSignals {
  databaseOk: boolean;
  redisOk: boolean;
  /** 0..1 fraction used; null when unknown (unknown is not zero). */
  diskUsedRatio: number | null;
  memoryUsedRatio: number | null;
  /** Age in minutes of the oldest pending job; null when unknown/no queue data. */
  queueLagMinutes: number | null;
  /** Failed jobs in the last hour; null when unknown. */
  failedJobsLastHour: number | null;
}

export interface HealthAlert {
  dedupeKey: string;
  severity: 'critico' | 'aviso';
  event: string;
  message: string;
}

export const HEALTH_THRESHOLDS = {
  diskWarn: 0.85,
  diskCritical: 0.95,
  memoryWarn: 0.9,
  queueLagWarnMinutes: 30,
  queueLagCriticalMinutes: 120,
  failedJobsWarn: 5,
  failedJobsCritical: 25,
} as const;

export function evaluateHealth(signals: HealthSignals): {
  status: 'ok' | 'degradado' | 'indisponivel';
  alerts: HealthAlert[];
} {
  const alerts: HealthAlert[] = [];
  const add = (dedupeKey: string, severity: HealthAlert['severity'], message: string) =>
    alerts.push({ dedupeKey, severity, event: dedupeKey, message });

  if (!signals.databaseOk) add('saude.banco', 'critico', 'Banco de dados não respondeu à verificação.');
  if (!signals.redisOk) add('saude.redis', 'critico', 'Redis não respondeu à verificação.');
  if (signals.diskUsedRatio !== null && signals.diskUsedRatio >= HEALTH_THRESHOLDS.diskCritical) {
    add('saude.disco', 'critico', `Disco sob pressão: ${Math.round(signals.diskUsedRatio * 100)}% usado.`);
  } else if (signals.diskUsedRatio !== null && signals.diskUsedRatio >= HEALTH_THRESHOLDS.diskWarn) {
    add('saude.disco', 'aviso', `Disco acima do limite de aviso: ${Math.round(signals.diskUsedRatio * 100)}% usado.`);
  }
  if (signals.memoryUsedRatio !== null && signals.memoryUsedRatio >= HEALTH_THRESHOLDS.memoryWarn) {
    add('saude.memoria', 'aviso', `Memória sob pressão: ${Math.round(signals.memoryUsedRatio * 100)}% usada.`);
  }
  if (signals.queueLagMinutes !== null && signals.queueLagMinutes >= HEALTH_THRESHOLDS.queueLagCriticalMinutes) {
    add('saude.fila', 'critico', `Fila atrasada: job mais antigo aguardando há ${Math.round(signals.queueLagMinutes)} min.`);
  } else if (signals.queueLagMinutes !== null && signals.queueLagMinutes >= HEALTH_THRESHOLDS.queueLagWarnMinutes) {
    add('saude.fila', 'aviso', `Fila atrasada: job mais antigo aguardando há ${Math.round(signals.queueLagMinutes)} min.`);
  }
  if (signals.failedJobsLastHour !== null && signals.failedJobsLastHour >= HEALTH_THRESHOLDS.failedJobsCritical) {
    add('saude.jobs', 'critico', `${signals.failedJobsLastHour} jobs falharam na última hora.`);
  } else if (signals.failedJobsLastHour !== null && signals.failedJobsLastHour >= HEALTH_THRESHOLDS.failedJobsWarn) {
    add('saude.jobs', 'aviso', `${signals.failedJobsLastHour} jobs falharam na última hora.`);
  }

  const status = alerts.some((a) => a.severity === 'critico')
    ? signals.databaseOk && signals.redisOk
      ? 'degradado'
      : 'indisponivel'
    : alerts.length
      ? 'degradado'
      : 'ok';
  return { status, alerts };
}

/**
 * Decide alert transitions against the previously firing set: new alerts
 * fire, persisting alerts respect the cooldown before re-notifying, and
 * alerts that disappeared resolve (and notify resolution once).
 */
export function planAlertTransitions(input: {
  current: HealthAlert[];
  firing: Array<{ dedupeKey: string; lastNotifiedAt: string | Date | null }>;
  now: Date;
  cooldownMinutes?: number;
}): { fire: HealthAlert[]; renotify: HealthAlert[]; resolve: string[] } {
  const cooldownMs = (input.cooldownMinutes ?? 60) * 60_000;
  const firingByKey = new Map(input.firing.map((f) => [f.dedupeKey, f]));
  const currentKeys = new Set(input.current.map((a) => a.dedupeKey));
  const fire: HealthAlert[] = [];
  const renotify: HealthAlert[] = [];
  for (const alert of input.current) {
    const existing = firingByKey.get(alert.dedupeKey);
    if (!existing) fire.push(alert);
    else if (
      !existing.lastNotifiedAt ||
      +input.now - +new Date(existing.lastNotifiedAt) >= cooldownMs
    ) {
      renotify.push(alert);
    }
  }
  const resolve = input.firing.filter((f) => !currentKeys.has(f.dedupeKey)).map((f) => f.dedupeKey);
  return { fire, renotify, resolve };
}

export function buildAlertPayload(input: {
  kind: 'disparado' | 'resolvido';
  alert: HealthAlert;
  correlationId: string;
  now?: Date;
}) {
  return {
    tipo: input.kind,
    severidade: input.alert.severity,
    evento: input.alert.event,
    mensagem: input.alert.message,
    correlationId: input.correlationId,
    em: (input.now ?? new Date()).toISOString(),
    origem: 'organicat-observabilidade',
  };
}

// ---------------------------------------------------------------------------
// Front C (decisão 2026-12-28) · Retenção 90 dias + double opt-in
// ---------------------------------------------------------------------------

/** Dias de retenção dos dados da organização após o cancelamento/fim do
 * período pago. Decisão do João em 2026-12-28; não é env-tunável para baixo
 * sem nova decisão (o job aceita override apenas para cima/testes). */
export const ORG_DATA_RETENTION_DAYS = 90;

export interface SubscriptionRetentionLike {
  cancelAt?: string | Date | null;
  currentPeriodEnd?: string | Date | null;
  deletedAt?: string | Date | null;
  isLifetime?: boolean | null;
  gracePeriodEnd?: string | Date | null;
}

const toTime = (v: string | Date | null | undefined): number | null => {
  if (!v) return null;
  const t = +new Date(v);
  return Number.isFinite(t) ? t : null;
};

/**
 * Anchor instant from which the 90-day retention clock runs, or null when
 * the subscription has not ended. An ended subscription is one with a
 * scheduled/effective cancellation (`cancelAt`) or a soft-deleted row
 * (`deletedAt`, set by the expiry sweep). The anchor is the LATEST of
 * cancelAt / currentPeriodEnd / deletedAt / gracePeriodEnd so paid time and
 * dunning grace are never cut short: cancelling early keeps data until the
 * paid period (and grace) ends, then +90 days. Lifetime rows never purge.
 * A reactivated subscription (cancelAt cleared, deletedAt null) returns
 * null, which is what protects a returning customer from the purge.
 */
export function orgRetentionAnchor(
  sub: SubscriptionRetentionLike | null | undefined,
): Date | null {
  if (!sub || sub.isLifetime) return null;
  const cancelAt = toTime(sub.cancelAt);
  const deletedAt = toTime(sub.deletedAt);
  if (cancelAt === null && deletedAt === null) return null;
  const candidates = [
    cancelAt,
    deletedAt,
    toTime(sub.currentPeriodEnd),
    toTime(sub.gracePeriodEnd),
  ].filter((t): t is number => t !== null);
  return new Date(Math.max(...candidates));
}

export function orgRetentionPurgeDueAt(
  sub: SubscriptionRetentionLike | null | undefined,
  retentionDays: number = ORG_DATA_RETENTION_DAYS,
): Date | null {
  const anchor = orgRetentionAnchor(sub);
  if (!anchor) return null;
  return new Date(anchor.getTime() + retentionDays * 86_400_000);
}

export function isOrgRetentionPurgeDue(
  sub: SubscriptionRetentionLike | null | undefined,
  now: Date,
  retentionDays: number = ORG_DATA_RETENTION_DAYS,
): boolean {
  const due = orgRetentionPurgeDueAt(sub, retentionDays);
  return due !== null && due.getTime() <= now.getTime();
}

// --- Double opt-in de leads de página pública ------------------------------

/** Validade do link de confirmação enviado ao e-mail do lead. */
export const LEAD_OPT_IN_TOKEN_TTL_HOURS = 72;
/** Intervalo mínimo entre envios do link para o mesmo lead. */
export const LEAD_OPT_IN_RESEND_MIN_INTERVAL_MINUTES = 10;
/** Teto de envios por janela de 24h para o mesmo lead. */
export const LEAD_OPT_IN_MAX_SENDS_PER_DAY = 5;

export interface LeadOptInSendState {
  optInLastSentAt?: string | Date | null;
  optInSendCount?: number | null;
  optInSendWindowStartAt?: string | Date | null;
}

export type LeadOptInSendDecision =
  | { allowed: true; sendCount: number; windowStartAt: Date }
  | { allowed: false; reason: 'intervalo-minimo' | 'limite-diario'; retryAfterSeconds: number };

/**
 * Resend throttle for the double opt-in e-mail: at most one send per
 * LEAD_OPT_IN_RESEND_MIN_INTERVAL_MINUTES and at most
 * LEAD_OPT_IN_MAX_SENDS_PER_DAY inside a rolling 24h window anchored at the
 * first send of the window. Pure: the caller persists sendCount/windowStartAt
 * returned on an allowed decision.
 */
export function leadOptInSendDecision(
  state: LeadOptInSendState,
  now: Date,
): LeadOptInSendDecision {
  const windowStart = toTime(state.optInSendWindowStartAt);
  const lastSent = toTime(state.optInLastSentAt);
  const windowMs = 24 * 60 * 60 * 1000;
  const inWindow = windowStart !== null && now.getTime() - windowStart < windowMs;
  const count = inWindow ? (state.optInSendCount ?? 0) : 0;
  if (count >= LEAD_OPT_IN_MAX_SENDS_PER_DAY && windowStart !== null) {
    return {
      allowed: false,
      reason: 'limite-diario',
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((windowStart + windowMs - now.getTime()) / 1000),
      ),
    };
  }
  const minIntervalMs = LEAD_OPT_IN_RESEND_MIN_INTERVAL_MINUTES * 60 * 1000;
  if (lastSent !== null && now.getTime() - lastSent < minIntervalMs) {
    return {
      allowed: false,
      reason: 'intervalo-minimo',
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((lastSent + minIntervalMs - now.getTime()) / 1000),
      ),
    };
  }
  return {
    allowed: true,
    sendCount: count + 1,
    windowStartAt: inWindow && windowStart !== null ? new Date(windowStart) : now,
  };
}
