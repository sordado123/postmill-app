import { Injectable } from '@nestjs/common';
import { createHmac } from 'crypto';
import { PrismaRepository } from '@postmill-ai/nestjs-libraries/database/prisma/prisma.service';

/**
 * Trial anti-abuse (Organicat F1-02): one 14-day trial per identity signal.
 * Signals are HMAC-SHA-256 hashes keyed by TRIAL_SIGNAL_SALT — never the raw
 * email/document:
 *  - `email`: checkout user's email, lowercased, `+tag` stripped.
 *  - `taxid`: CPF/CNPJ digits, when collected at checkout.
 * Limits (documented, accepted): a new email + new document defeats it;
 * shared documents (accountant paying for clients) can false-positive, so a
 * denied trial only removes the free period — purchase still proceeds.
 *
 * Fail closed (audit H3): there is NO public default salt. With a known salt
 * the CPF hash space (~10^9 valid documents) is dictionary-attackable from a
 * table dump, i.e. recoverable PII. Outside explicit development/test,
 * a missing or short (<16 chars) TRIAL_SIGNAL_SALT throws instead of hashing
 * with a guessable key — set a long random secret in production (see
 * .env.example). Rotating it resets the anti-abuse history.
 */
const MIN_TRIAL_SALT_LENGTH = 16;

function trialSignalSalt(): string {
  const salt = (process.env.TRIAL_SIGNAL_SALT || '').trim();
  const nodeEnv = process.env.NODE_ENV;
  if (salt && (nodeEnv !== 'production' || salt.length >= MIN_TRIAL_SALT_LENGTH)) {
    return salt;
  }
  if (!salt && (nodeEnv === 'development' || nodeEnv === 'test')) {
    // Explicit local/dev only — never reachable in production.
    return 'organicat-trial-dev-only';
  }
  throw new Error(
    'TRIAL_SIGNAL_SALT não configurado (ou curto demais): defina um segredo aleatório com pelo menos 16 caracteres. Trial desativado até corrigir.',
  );
}

/**
 * Retention (audit billing M16): claims expire after TRIAL_CLAIM_TTL_DAYS
 * (default 730 = 24 months, LGPD storage limitation) and are purged by the
 * daily billing sweep; expired rows are also ignored/replaced on reserve
 * and signup so a stale claim never blocks forever. Operator override for
 * false positives (shared accountant document): grant the plan manually
 * (super-admin add-subscription, audited) or delete the TrialClaim row.
 */
export function trialClaimTtlDays(): number {
  const parsed = Number(process.env.TRIAL_CLAIM_TTL_DAYS);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 730;
}

export function trialClaimCutoff(now: Date = new Date()): Date {
  return new Date(now.getTime() - trialClaimTtlDays() * 24 * 60 * 60 * 1000);
}

// Domains where +tag addressing is the same mailbox (audit M16: stripping
// +tag everywhere false-positives providers where it is a distinct
// account; not stripping on Gmail lets dots/+tag bypass trivially).
const PLUS_TAG_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'msn.com',
  'icloud.com',
  'me.com',
  'proton.me',
  'protonmail.com',
]);

export function normalizeTrialEmail(value: string): string {
  const email = value.trim().toLowerCase();
  const at = email.lastIndexOf('@');
  if (at <= 0) return email;
  let local = email.slice(0, at);
  let domain = email.slice(at + 1);
  if (domain === 'googlemail.com') domain = 'gmail.com';
  if (PLUS_TAG_DOMAINS.has(domain)) {
    local = local.split('+')[0];
  }
  if (domain === 'gmail.com') {
    local = local.replace(/\./g, '');
  }
  return `${local}@${domain}`;
}

export function trialSignalHash(kind: 'email' | 'taxid', value: string): string {
  const normalized =
    kind === 'email' ? normalizeTrialEmail(value) : value.replace(/\D/g, '');
  return createHmac('sha256', trialSignalSalt())
    .update(`${kind}:${normalized}`)
    .digest('hex');
}

export interface TrialClaimReservation {
  /** True only when every signal is owned by this org after the reserve. */
  granted: boolean;
  /**
   * Hashes this call actually inserted (not pre-existing own claims).
   * The caller releases exactly these if the checkout then fails, so a
   * vendor error does not burn the trial — and a pre-existing claim is
   * never released by a later failed retry.
   */
  reserved: string[];
  /** Hashes owned by a different organization (trial denied). */
  claimedByOther: string[];
}

@Injectable()
export class TrialClaimRepository {
  constructor(private readonly _prisma: PrismaRepository<'paymentEvent'>) {}

  private get _model() {
    return (this._prisma.model as unknown as {
      trialClaim: {
        findMany(args: unknown): Promise<Array<{ signalHash: string; organizationId: string }>>;
        createMany(args: unknown): Promise<{ count: number }>;
        deleteMany(args: unknown): Promise<{ count: number }>;
      };
    }).trialClaim;
  }

  /** Hashes already claimed by a DIFFERENT organization (unexpired only). */
  async claimedByOtherOrg(hashes: string[], organizationId: string): Promise<string[]> {
    if (!hashes.length) return [];
    const rows = await this._model.findMany({
      where: {
        signalHash: { in: hashes },
        organizationId: { not: organizationId },
        createdAt: { gte: trialClaimCutoff() },
      },
      select: { signalHash: true, organizationId: true },
    });
    return rows.map((r) => r.signalHash);
  }

  /** Delete claims past the retention TTL. Returns rows purged. */
  async purgeExpired(now: Date = new Date()): Promise<number> {
    const result = await this._model.deleteMany({
      where: { createdAt: { lt: trialClaimCutoff(now) } },
    });
    return result.count;
  }

  /** Record claims for this org; unique signalHash makes races lose silently. */
  async record(hashes: string[], organizationId: string): Promise<void> {
    if (!hashes.length) return;
    await this._model.createMany({
      data: hashes.map((signalHash) => ({ signalHash, organizationId })),
      skipDuplicates: true,
    });
  }

  /**
   * Atomically reserve the trial signals BEFORE any vendor call (audit H7).
   *
   * The old checkout flow checked `claimedByOtherOrg`, spent seconds in the
   * vendor checkout, then recorded the claim with failures swallowed — two
   * orgs sharing an email/CPF both passed the check and both got a trial,
   * and a failed record granted a trial with no claim at all.
   *
   * Here the unique `signalHash` primary key is the lock: `createMany`
   * with `skipDuplicates` inserts what is still free in one statement, and
   * ownership is re-read afterwards. Exactly one racer ends up owning each
   * hash; the loser sees the winner's row and is denied. A signal already
   * owned by THIS org (same-org retry of an abandoned checkout) still
   * grants. When denied after partially inserting (e.g. email free but
   * document claimed elsewhere), the rows this call inserted are released
   * again so a denied trial does not burn the other signal.
   *
   * Throws on database failure: the caller must then NOT concede the
   * trial (the purchase may still proceed paid).
   */
  async reserve(hashes: string[], organizationId: string): Promise<TrialClaimReservation> {
    const unique = [...new Set(hashes)];
    if (!unique.length) {
      return { granted: false, reserved: [], claimedByOther: [] };
    }
    // Expired claims are replaced, not honored (M16 retention).
    await this._model.deleteMany({
      where: { signalHash: { in: unique }, createdAt: { lt: trialClaimCutoff() } },
    });
    const existing = await this._model.findMany({
      where: { signalHash: { in: unique } },
      select: { signalHash: true, organizationId: true },
    });
    const claimedByOther = existing
      .filter((row) => row.organizationId !== organizationId)
      .map((row) => row.signalHash);
    if (claimedByOther.length) {
      return { granted: false, reserved: [], claimedByOther };
    }
    const owned = new Set(existing.map((row) => row.signalHash));
    const candidates = unique.filter((hash) => !owned.has(hash));
    if (candidates.length) {
      await this._model.createMany({
        data: candidates.map((signalHash) => ({ signalHash, organizationId })),
        skipDuplicates: true,
      });
      // Re-read ownership: a concurrent reserve for another org may have
      // won one of the candidates between the check above and the insert
      // (its row made our insert skip that hash).
      const after = await this._model.findMany({
        where: { signalHash: { in: unique } },
        select: { signalHash: true, organizationId: true },
      });
      const lost = after
        .filter((row) => row.organizationId !== organizationId)
        .map((row) => row.signalHash);
      const missing = unique.filter(
        (hash) => !after.some((row) => row.signalHash === hash)
      );
      if (lost.length || missing.length) {
        // Roll back only what this call inserted: candidates now owned by
        // us were not pre-existing (checked above) and same-org checkouts
        // are serialized by the billing lock, so they are ours to release.
        const inserted = candidates.filter((hash) =>
          after.some(
            (row) => row.signalHash === hash && row.organizationId === organizationId
          )
        );
        if (inserted.length) {
          await this.release(inserted, organizationId);
        }
        return { granted: false, reserved: [], claimedByOther: lost };
      }
    }
    return { granted: true, reserved: candidates, claimedByOther: [] };
  }

  /**
   * Release claims this org reserved when the checkout that justified them
   * failed before granting anything. Scoped by organizationId so it can
   * never delete another org's claim.
   */
  async release(hashes: string[], organizationId: string): Promise<void> {
    if (!hashes.length) return;
    await this._model.deleteMany({
      where: { signalHash: { in: hashes }, organizationId },
    });
  }
}
