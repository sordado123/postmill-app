import { describe, expect, it } from 'vitest';
import { compareObservations, normalizeTopic, similarity, usableSource } from './research.logic';

// Audit 2026-12-28 channels test gaps: research logic had no spec.
describe('research logic', () => {
  it('normalizes accents/case/punctuation for topic fingerprints', () => {
    expect(normalizeTopic('  Educação, BASTIDORES! ')).toBe('educacao bastidores');
    expect(similarity('educação bastidores produto', 'educacao bastidores')).toBeCloseTo(2 / 3);
    expect(similarity('', '')).toBe(0);
  });

  it('usableSource requires enabled + authorized + verified rights + unexpired', () => {
    const now = Date.parse('2026-12-28T00:00:00Z');
    const base = { enabled: true, authorized: true, rights: 'REFERENCE', permissionExpiresAt: null };
    expect(usableSource(base, now)).toBe(true);
    expect(usableSource({ ...base, enabled: false }, now)).toBe(false);
    expect(usableSource({ ...base, authorized: false }, now)).toBe(false);
    expect(usableSource({ ...base, rights: 'UNVERIFIED' }, now)).toBe(false);
    expect(usableSource({ ...base, permissionExpiresAt: new Date(now - 1) }, now)).toBe(false);
    expect(usableSource({ ...base, permissionExpiresAt: new Date(now + 1) }, now)).toBe(true);
  });

  it('compareObservations needs a verified window and >=3 peers; missing views are not zero', () => {
    const row = (externalId: string, views: number | null, extra: Record<string, unknown> = {}) => ({
      externalId, sourceId: 's1', author: 'a', format: 'reel', windowHours: 48,
      measurementReliable: true, views,
      publishedAt: '2026-12-20T00:00:00Z', measuredAt: '2026-12-22T00:00:00Z', ...extra,
    });
    const [target] = compareObservations([
      row('t', 48000), row('p1', 6000), row('p2', 8000), row('p3', 12000),
      row('older', 500000, { windowHours: 96 }), row('image', 510000, { format: 'image' }),
    ]);
    expect(target.comparison).toMatchObject({ comparable: true, sampleSize: 3, median: 8000, multiplier: 6 });

    const [sparse] = compareObservations([row('t', 48000), row('p1', 8000)]);
    expect(sparse.comparison).toMatchObject({ comparable: false, reason: 'INSUFFICIENT_HISTORY' });

    const [unverified] = compareObservations([row('t', 200, { measurementReliable: false })]);
    expect(unverified.comparison).toMatchObject({ comparable: false, reason: 'WINDOW_UNVERIFIED' });

    const [missing] = compareObservations([
      row('t', null), row('p1', 100), row('p2', 100), row('p3', 100),
    ]);
    expect(missing.comparison).toMatchObject({ comparable: false, reason: 'METRIC_UNKNOWN', multiplier: null });
  });
});
