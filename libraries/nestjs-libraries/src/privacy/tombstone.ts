import { createHash } from 'crypto';
import { ERASURE_RETENTIONS } from '@postmill-ai/helpers/organicat/privacy-observability';

// Salted hash of an erased subject id. The pepper is operator configuration
// (ORGANICAT_TOMBSTONE_PEPPER); without it the hash is still one-way, but a
// pepper kept outside the database prevents dictionary checks against known
// ids if the tombstone list leaks. Changing the pepper invalidates matching
// against previously exported lists — treat it as a long-lived secret.
export function tombstoneHash(subjectType: 'USER' | 'ORGANIZATION', subjectId: string): string {
  const pepper = process.env.ORGANICAT_TOMBSTONE_PEPPER || '';
  return createHash('sha256').update(`${pepper}:${subjectType}:${subjectId}`).digest('hex');
}

export function hashIp(ip: string | undefined): string | null {
  if (!ip) return null;
  const pepper = process.env.ORGANICAT_TOMBSTONE_PEPPER || '';
  return createHash('sha256').update(`${pepper}:ip:${ip}`).digest('hex');
}

/**
 * Write/refresh the erasure tombstone BEFORE the data is erased, so a crash
 * mid-erasure (or a later backup restore) still leaves the subject on the
 * reapplication list. Best-effort against a not-yet-migrated client: returns
 * false and logs instead of blocking a lawful erasure; the caller surfaces it.
 */
export async function writeTombstone(
  prisma: any,
  subjectType: 'USER' | 'ORGANIZATION',
  subjectId: string,
  scope: 'CONTA' | 'ORGANIZACAO',
  logger?: { warn: (msg: string) => void }
): Promise<boolean> {
  const model = prisma?.erasureTombstone;
  if (!model?.upsert) {
    logger?.warn('Erasure tombstone model unavailable (migration pending?); erasure proceeds without tombstone.');
    return false;
  }
  try {
    await model.upsert({
      where: { subjectHash: tombstoneHash(subjectType, subjectId) },
      create: {
        subjectType,
        subjectHash: tombstoneHash(subjectType, subjectId),
        scope,
        status: 'PENDING',
        retentions: ERASURE_RETENTIONS as any,
      },
      update: { status: 'PENDING' },
    });
    return true;
  } catch (err) {
    logger?.warn(`Failed to write erasure tombstone: ${(err as Error)?.message}`);
    return false;
  }
}

export async function completeTombstone(
  prisma: any,
  subjectType: 'USER' | 'ORGANIZATION',
  subjectId: string,
  status: 'COMPLETED' | 'REAPPLIED' = 'COMPLETED'
): Promise<void> {
  const model = prisma?.erasureTombstone;
  if (!model?.updateMany) return;
  try {
    await model.updateMany({
      where: { subjectHash: tombstoneHash(subjectType, subjectId) },
      data: {
        status,
        deletedAt: new Date(),
        ...(status === 'REAPPLIED' ? { reappliedAt: new Date() } : {}),
      },
    });
  } catch {
    // Tombstone stays PENDING; reapplication is idempotent, so this is safe.
  }
}
