import { describe, expect, it } from 'vitest';
import { defaultPilotConfig, pilotConfigSchema, pilotTariffCents, resolvePilotMode } from './pilot';

const tariff = {
  amountCents: 100, currency: 'BRL' as const, brlPerUnit: 1,
  observedAt: '2026-12-01T00:00:00.000Z', validUntil: '2027-01-31T00:00:00.000Z',
  basis: 'preço declarado pelo operador', marginPct: 20,
};
const now = new Date('2026-12-28T12:00:00.000Z');

describe('pilot policy resolution (F7-01)', () => {
  it('strongest restriction wins across scopes', () => {
    expect(resolvePilotMode(['AUTO', 'AUTO'])).toBe('AUTO');
    expect(resolvePilotMode(['AUTO', 'COPILOT'])).toBe('COPILOT');
    expect(resolvePilotMode(['COPILOT', 'MANUAL', 'AUTO'])).toBe('MANUAL');
    // D-14: empty/invalid scope resolves to the most restrictive mode.
    expect(resolvePilotMode([])).toBe('MANUAL');
    expect(resolvePilotMode(['bogus'])).toBe('MANUAL');
  });
});

describe('pilot tariff (F7-02: unknown cost never becomes zero)', () => {
  it('applies margin and rounds up', () => {
    expect(pilotTariffCents(tariff, now)).toBe(120);
    expect(pilotTariffCents({ ...tariff, amountCents: 101, marginPct: 0 }, now)).toBe(101);
  });
  it('converts foreign currency with declared rate', () => {
    expect(pilotTariffCents({ ...tariff, currency: 'USD', brlPerUnit: 5.5, marginPct: 0 }, now)).toBe(550);
  });
  it('rejects expired, future or inconsistent tariffs instead of pricing at zero', () => {
    expect(() => pilotTariffCents({ ...tariff, validUntil: '2026-12-20T00:00:00.000Z' }, now)).toThrow();
    expect(() => pilotTariffCents({ ...tariff, observedAt: '2027-01-01T00:00:00.000Z' }, now)).toThrow();
    expect(() => pilotTariffCents({ ...tariff, brlPerUnit: 2 }, now)).toThrow();
  });
});

describe('pilot config guards', () => {
  const pool = { ...defaultPilotConfig, name: 'Rotina', projectIds: ['piece-1'] };
  it('accepts an explicit pool operation without paid AI', () => {
    expect(pilotConfigSchema.parse(pool).sourceMode).toBe('POOL');
  });
  it('publish requires export, calendar and an explicit destination', () => {
    expect(() => pilotConfigSchema.parse({ ...pool, actions: { ...pool.actions, publish: true } })).toThrow();
  });
  it('strategy source requires recipe and authorized script generation', () => {
    expect(() => pilotConfigSchema.parse({ ...pool, sourceMode: 'STRATEGY', projectIds: [] })).toThrow();
    const strategy = {
      ...pool, sourceMode: 'STRATEGY' as const, projectIds: [], recipeId: 'recipe-1',
      actions: { ...pool.actions, writeScript: true },
      ai: { provider: 'openai', version: 'v1', model: 'm', enabled: false, tariff },
    };
    expect(pilotConfigSchema.parse(strategy).recipeId).toBe('recipe-1');
  });
  it('paid AI review or script generation requires provider, model and tariff', () => {
    expect(() => pilotConfigSchema.parse({ ...pool, ai: { ...pool.ai, enabled: true } })).toThrow();
    expect(() => pilotConfigSchema.parse({
      ...pool, actions: { ...pool.actions, writeScript: true },
    })).toThrow();
  });
  it('rejects duplicate asset/project ids and triggers (D-14)', () => {
    expect(() => pilotConfigSchema.parse({ ...pool, projectIds: ['piece-1', 'piece-1'] })).toThrow();
    expect(() => pilotConfigSchema.parse({ ...pool, assetIds: ['a', 'a'] })).toThrow();
    expect(() => pilotConfigSchema.parse({ ...pool, triggers: ['MANUAL', 'MANUAL'] })).toThrow();
  });
  it('rejects duplicate destinations', () => {
    const destination = { integrationId: 'chan-1', settings: {} };
    expect(() => pilotConfigSchema.parse({ ...pool, destinations: [destination, destination] })).toThrow();
  });
});
