import { describe, it, expect, vi, afterEach } from 'vitest';
import { TrialClaimRepository, trialSignalHash } from './trial-claim.repository';

describe('trialSignalHash', () => {
  const savedSalt = process.env.TRIAL_SIGNAL_SALT;
  const savedEnv = process.env.NODE_ENV;
  afterEach(() => {
    if (savedSalt === undefined) delete process.env.TRIAL_SIGNAL_SALT;
    else process.env.TRIAL_SIGNAL_SALT = savedSalt;
    if (savedEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = savedEnv;
  });

  it('normalizes email case and +tag, document punctuation', () => {
    process.env.TRIAL_SIGNAL_SALT = 'test-salt-with-enough-length';
    expect(trialSignalHash('email', ' Maria+promo@Gmail.com ')).toBe(trialSignalHash('email', 'maria@gmail.com'));
    expect(trialSignalHash('taxid', '529.982.247-25')).toBe(trialSignalHash('taxid', '52998224725'));
    expect(trialSignalHash('email', 'maria@x.com')).not.toContain('maria');
  });

  it('M16: gmail dots/googlemail normalize; +tag elsewhere stays distinct', () => {
    process.env.TRIAL_SIGNAL_SALT = 'test-salt-with-enough-length';
    expect(trialSignalHash('email', 'ma.ria+promo@googlemail.com')).toBe(
      trialSignalHash('email', 'maria@gmail.com')
    );
    expect(trialSignalHash('email', 'maria+promo@empresa.com.br')).not.toBe(
      trialSignalHash('email', 'maria@empresa.com.br')
    );
  });

  it('H3: fails closed in production without a strong TRIAL_SIGNAL_SALT', () => {
    process.env.NODE_ENV = 'production';
    delete process.env.TRIAL_SIGNAL_SALT;
    expect(() => trialSignalHash('taxid', '52998224725')).toThrow(/TRIAL_SIGNAL_SALT/);
    process.env.TRIAL_SIGNAL_SALT = 'short';
    expect(() => trialSignalHash('email', 'maria@x.com')).toThrow(/TRIAL_SIGNAL_SALT/);
    process.env.TRIAL_SIGNAL_SALT = 'a-long-random-production-secret';
    expect(trialSignalHash('email', 'maria@x.com')).toMatch(/^[0-9a-f]{64}$/);
  });

  it('H3: no public default outside explicit development/test; the salt keys the hash', () => {
    delete process.env.TRIAL_SIGNAL_SALT;
    process.env.NODE_ENV = 'staging';
    expect(() => trialSignalHash('email', 'maria@x.com')).toThrow(/TRIAL_SIGNAL_SALT/);
    process.env.NODE_ENV = 'development';
    const devHash = trialSignalHash('email', 'maria@x.com');
    process.env.NODE_ENV = 'production';
    process.env.TRIAL_SIGNAL_SALT = 'a-long-random-production-secret';
    expect(trialSignalHash('email', 'maria@x.com')).not.toBe(devHash);
  });
});

describe('TrialClaimRepository', () => {
  it('reports only claims from other orgs and records with skipDuplicates', async () => {
    const model = {
      findMany: vi.fn().mockResolvedValue([{ signalHash: 'h1', organizationId: 'org-2' }]),
      createMany: vi.fn().mockResolvedValue({ count: 1 }),
    };
    const repo = new TrialClaimRepository({ model: { trialClaim: model } } as never);
    await expect(repo.claimedByOtherOrg(['h1', 'h2'], 'org-1')).resolves.toEqual(['h1']);
    expect(model.findMany.mock.calls[0][0].where.organizationId).toEqual({ not: 'org-1' });
    await repo.record(['h2'], 'org-1');
    expect(model.createMany.mock.calls[0][0]).toMatchObject({ skipDuplicates: true });
  });
});

/**
 * In-memory TrialClaim table with the real unique-PK semantics:
 * createMany+skipDuplicates inserts only hashes not already present, as
 * one atomic step (the await points around it are where races interleave).
 */
function inMemoryTrialClaims() {
  const rows = new Map<string, string>();
  const model = {
    findMany: vi.fn(async ({ where }: any) => {
      const hashes: string[] = where.signalHash.in;
      return hashes
        .filter((hash) => rows.has(hash))
        .filter(
          (hash) =>
            !where.organizationId?.not || rows.get(hash) !== where.organizationId.not
        )
        .map((signalHash) => ({ signalHash, organizationId: rows.get(signalHash)! }));
    }),
    createMany: vi.fn(async ({ data }: any) => {
      let count = 0;
      for (const row of data) {
        if (!rows.has(row.signalHash)) {
          rows.set(row.signalHash, row.organizationId);
          count += 1;
        }
      }
      return { count };
    }),
    deleteMany: vi.fn(async ({ where }: any) => {
      let count = 0;
      for (const hash of where.signalHash.in) {
        if (rows.get(hash) === where.organizationId) {
          rows.delete(hash);
          count += 1;
        }
      }
      return { count };
    }),
  };
  const repo = new TrialClaimRepository({ model: { trialClaim: model } } as never);
  return { repo, rows, model };
}

describe('TrialClaimRepository.reserve (audit H7)', () => {
  it('grants once, denies the other org, and still grants same-org retries', async () => {
    const { repo, rows } = inMemoryTrialClaims();
    const first = await repo.reserve(['email-h', 'tax-h'], 'org-1');
    expect(first).toEqual({
      granted: true,
      reserved: ['email-h', 'tax-h'],
      claimedByOther: [],
    });

    const other = await repo.reserve(['email-h'], 'org-2');
    expect(other.granted).toBe(false);
    expect(other.claimedByOther).toEqual(['email-h']);

    // Same org retrying an abandoned trial checkout: already its claim.
    const retry = await repo.reserve(['email-h', 'tax-h'], 'org-1');
    expect(retry).toEqual({ granted: true, reserved: [], claimedByOther: [] });
    expect(rows.size).toBe(2);
  });

  it('two concurrent reserves for the same signal grant exactly one trial', async () => {
    const { repo, rows } = inMemoryTrialClaims();
    const [a, b] = await Promise.all([
      repo.reserve(['shared-h'], 'org-1'),
      repo.reserve(['shared-h'], 'org-2'),
    ]);
    expect([a.granted, b.granted].filter(Boolean)).toHaveLength(1);
    expect(rows.size).toBe(1);
    const loser = a.granted ? b : a;
    expect(loser.claimedByOther).toEqual(['shared-h']);
    expect(loser.reserved).toEqual([]);
  });

  it('a denied reserve does not burn the free signal', async () => {
    const { repo, rows } = inMemoryTrialClaims();
    await repo.reserve(['tax-h'], 'org-9');
    // email free, document already claimed elsewhere: denied, and the
    // email signal must not stay claimed by the denied org.
    const denied = await repo.reserve(['email-h', 'tax-h'], 'org-1');
    expect(denied.granted).toBe(false);
    expect(rows.has('email-h')).toBe(false);
    expect(rows.get('tax-h')).toBe('org-9');
    // So another org with that email can still get its trial.
    await expect(repo.reserve(['email-h'], 'org-2')).resolves.toMatchObject({
      granted: true,
    });
  });

  it('a partial loss in a race releases the signals this call inserted', async () => {
    const { repo, rows, model } = inMemoryTrialClaims();
    // Delay org-1's insert so org-2 wins the shared document first;
    // org-1 then inserts only its email, sees the loss on re-read, and
    // must roll the email claim back.
    const realCreateMany = model.createMany.getMockImplementation()!;
    model.createMany.mockImplementationOnce(async (args: any) => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      return realCreateMany(args);
    });
    const [a, b] = await Promise.all([
      repo.reserve(['email-h', 'tax-h'], 'org-1'),
      repo.reserve(['tax-h'], 'org-2'),
    ]);
    expect(b.granted).toBe(true);
    expect(a.granted).toBe(false);
    expect(a.claimedByOther).toEqual(['tax-h']);
    expect(rows.has('email-h')).toBe(false);
    expect(rows.get('tax-h')).toBe('org-2');
  });

  it('release only deletes claims owned by the releasing org', async () => {
    const { repo, rows } = inMemoryTrialClaims();
    const { reserved } = await repo.reserve(['h1'], 'org-1');
    await repo.release(reserved, 'org-2');
    expect(rows.get('h1')).toBe('org-1');
    await repo.release(reserved, 'org-1');
    expect(rows.has('h1')).toBe(false);
  });

  it('no signals never grants', async () => {
    const { repo } = inMemoryTrialClaims();
    await expect(repo.reserve([], 'org-1')).resolves.toEqual({
      granted: false,
      reserved: [],
      claimedByOther: [],
    });
  });

  it('database failure propagates instead of granting unrecorded', async () => {
    const model = {
      findMany: vi.fn().mockRejectedValue(new Error('db down')),
      createMany: vi.fn(),
      deleteMany: vi.fn(),
    };
    const repo = new TrialClaimRepository({ model: { trialClaim: model } } as never);
    await expect(repo.reserve(['h1'], 'org-1')).rejects.toThrow('db down');
  });
});


describe('TrialClaimRepository retention (audit M16)', () => {
  it('purgeExpired deletes only claims past the TTL cutoff', async () => {
    const model = {
      findMany: vi.fn(),
      createMany: vi.fn(),
      deleteMany: vi.fn().mockResolvedValue({ count: 3 }),
    };
    const repo = new TrialClaimRepository({ model: { trialClaim: model } } as never);
    await expect(repo.purgeExpired(new Date('2026-12-28T00:00:00Z'))).resolves.toBe(3);
    const where = model.deleteMany.mock.calls[0][0].where;
    expect(where.createdAt.lt).toBeInstanceOf(Date);
    // Default TTL 730 days before 2026-12-28.
    expect(where.createdAt.lt.toISOString().slice(0, 10)).toBe('2024-12-28');
  });
});
