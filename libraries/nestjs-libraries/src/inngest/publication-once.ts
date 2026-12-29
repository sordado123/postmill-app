import { createHash } from 'crypto';
import { BadBodyError, RefreshTokenError } from './errors';
// Explicit per-message rejection in a successful HTTP response.
export class PublicationRejectedError extends BadBodyError {}
const UNKNOWN = 'Resultado da publicação não confirmado. Confira o canal antes de reenviar.';
interface DeliveryPost { id: string; contentRevision?: number; publishDate?: Date | string | null }
interface Ledger {
  reserveDelivery(org: string, post: string, key: string, kind: string, occurrence: string): Promise<any>;
  finishDelivery(org: string, key: string, status: string, result: any): Promise<void>;
  markPublicationUnknown(org: string, post: string): Promise<void>;
}
const releaseUrl = (value: unknown): string => {
  try {
    const url = new URL(String(value || ''));
    if (!['http:', 'https:'].includes(url.protocol)) return '';
    url.username = ''; url.password = '';
    for (const key of [...url.searchParams.keys()]) if (/token|secret|password|authorization|api.?key/i.test(key)) url.searchParams.delete(key);
    return url.href;
  } catch { return ''; }
};
const receipts = (results: any[]) => results.map(item => ({
  id: String(item.id || ''), postId: String(item.postId || ''), releaseURL: releaseUrl(item.releaseURL),
  status: item.status === 'outcome_unknown' || !item.postId ? 'outcome_unknown' : 'completed',
  ...(Array.isArray(item.additionalReleases) ? { additionalReleases: item.additionalReleases.map((r: any) => ({ postId: String(r.postId || ''), releaseURL: releaseUrl(r.releaseURL) })) } : {}),
}));
/** Durable boundary around the final provider write. Never serialize credentials or vendor errors. */
export async function publicationOnce(ledger: Ledger, org: string, post: DeliveryPost, kind: string,
  publishedAt: string | undefined, action: () => Promise<any[]>, target = ''): Promise<any[]> {
  const occurrence = publishedAt || (post.publishDate ? new Date(post.publishDate).toISOString() : 'manual');
  const key = createHash('sha256').update(JSON.stringify([org, post.id, post.contentRevision || 0, kind, occurrence, target])).digest('hex');
  const unknown = (known: any[] = []) => {
    const targets = known.flatMap(item => [item, ...(Array.isArray(item.additionalReleases) ? item.additionalReleases : [])]);
    return [{ id: post.id, postId: [...new Set(targets.map(r => r.postId).filter(Boolean))].join(','),
      releaseURL: [...new Set(targets.map(r => r.releaseURL).filter(Boolean))].join(','), status: 'outcome_unknown', error: UNKNOWN }];
  };
  const reserved = await ledger.reserveDelivery(org, post.id, key, kind, occurrence);
  if (!reserved.acquired) {
    // M2: a reservation another execution just started is in flight, not
    // unknown. Throw a retryable in-progress error (the orchestrator retries
    // the step and then reads the confirmed receipt) instead of marking the
    // post unknown while the first execution may still confirm cleanly. Only
    // a stale 'started' row (crashed owner) falls through to unknown.
    if (reserved.status === 'started') {
      const startedAt = reserved.updatedAt ? new Date(reserved.updatedAt).getTime() : 0;
      if (startedAt && Date.now() - startedAt < 15 * 60000) {
        throw Object.assign(new Error('Publicação em andamento em outra execução. Aguarde a confirmação.'), {
          name: 'PublicationInProgressError', retryable: true,
        });
      }
    }
    if (reserved.status === 'confirmed' && Array.isArray(reserved.result) && reserved.result.length) return reserved.result as any[];
    if (reserved.status === 'partial') {
      const saved = reserved.result as any;
      throw Object.assign(new Error('Publicação parcial. Destinos confirmados preservados.'), {
        name: 'SocialPostPartialError', responses: saved.responses, totalTargets: saved.totalTargets, retryable: false,
      });
    }
    await ledger.markPublicationUnknown(org, post.id);
    return unknown(Array.isArray(reserved.result) ? reserved.result : []);
  }
  let result: any[];
  try {
    result = await action();
  } catch (error) {
    const partial = error as any;
    if (kind === 'comment' && Array.isArray(partial.responses) && partial.responses.length) {
      await ledger.finishDelivery(org, key, 'partial', { responses: receipts(partial.responses), totalTargets: partial.totalTargets || partial.responses.length });
      throw error;
    }
    if (error instanceof PublicationRejectedError || (error instanceof BadBodyError && error.status !== undefined && error.status >= 400 && error.status < 500 && error.status !== 408) || error instanceof RefreshTokenError || (error as any)?.status === 429) {
      await ledger.finishDelivery(org, key, 'rejected', []);
      throw error;
    }
    // A timeout/transport/opaque server failure after starting a write is
    // ambiguous. Returning a result memoizes the durable step, instead of
    // letting the orchestrator call the provider again.
    const known = Array.isArray(partial.responses) ? receipts(partial.responses) : [];
    await ledger.finishDelivery(org, key, 'unknown', known);
    await ledger.markPublicationUnknown(org, post.id);
    return unknown(known);
  }
  const safe = receipts(result || []);
  const uncertain = !safe.length || safe.some(r => r.status === 'outcome_unknown');
  await ledger.finishDelivery(org, key, uncertain ? 'unknown' : 'confirmed', safe);
  if (uncertain) {
    await ledger.markPublicationUnknown(org, post.id);
    return unknown(safe);
  }
  return result;
}
