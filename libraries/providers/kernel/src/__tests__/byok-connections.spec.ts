// UNVERIFIED vs live keys. These HTTP fixtures exercise auth-only adapter requests.
import { describe, it, expect } from 'vitest';
import { openaiAiModule } from '../../../openai/src/v1/ai.adapter';
import { anthropicAiModule } from '../../../anthropic/src/v1/ai.adapter';
import { googleAiModule } from '../../../google/src/v1/ai.adapter';
import { openrouterAiModule } from '../../../openrouter/src/v1/ai.adapter';
import { falMediaModule } from '../../../fal/src/v1/media.adapter';
import { replicateMediaModule } from '../../../replicate/src/v1/media.adapter';
import { elevenlabsMediaModule } from '../../../elevenlabs/src/v1/media.adapter';
import { makeCtx, res } from '../testing/media-int-helpers';
import { checkConnection } from '@postmill-ai/nestjs-libraries/providers/connection-result';

const providers = [
  ['openai', openaiAiModule, 'ai'], ['anthropic', anthropicAiModule, 'ai'],
  ['google', googleAiModule, 'ai'], ['openrouter', openrouterAiModule, 'ai'],
  ['fal', falMediaModule, 'media'], ['replicate', replicateMediaModule, 'media'],
  ['elevenlabs', elevenlabsMediaModule, 'media'],
] as const;

describe.each(providers)('BYOK %s auth boundary', (_name, module, domain) => {
  it.each([
    [200, '', undefined], [401, 'Invalid API key', 'INVALID_CREDENTIALS'],
    [402, 'insufficient_quota', 'INSUFFICIENT_BALANCE'],
    [429, 'rate_limit_exceeded', 'RATE_LIMITED'],
    [503, 'service unavailable', 'UNAVAILABLE'],
  ] as const)('handles HTTP %s without a generation or secret in the response', async (status, message, code) => {
    const secret = 'synthetic-byok-secret-do-not-return';
    const { ctx, recs } = makeCtx(() => res(status === 200
      ? { data: [], models: [], object: 'list' }
      : { error: { message: secret + ' ' + message } }, status === 200, status));
    const adapter = module.create(ctx as any) as any;
    const result = await checkConnection(() => domain === 'ai'
      ? adapter.validateCredentials({ apiKey: secret })
      : adapter.testConnection({ credentials: { apiKey: secret } }));
    expect(result.ok).toBe(status === 200);
    if (code) expect(result).toMatchObject({ code });
    expect(JSON.stringify(result)).not.toContain(secret);
    expect(recs.length).toBeGreaterThan(0);
    expect(recs.every(r => r.method === 'GET')).toBe(true);
  });
});
