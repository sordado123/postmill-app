import { describe, expect, it, vi } from 'vitest';

vi.mock('@postmill-ai/nestjs-libraries/dtos/webhooks/webhook.url.validator', () => ({
  isSafePublicHttpsUrl: vi.fn(async (url: string) => url.startsWith('https://api.example.com')),
}));

import { assertBaseUrlSafe, sanitizeBaseUrlForDisplay } from './base-url';

describe('assertBaseUrlSafe (audit A6)', () => {
  it('rejects userinfo, any query string and fragments', async () => {
    await expect(assertBaseUrlSafe('https://user:pass@api.example.com/v1')).rejects.toThrow(/credenciais/);
    await expect(assertBaseUrlSafe('https://api.example.com/v1?auth=secret')).rejects.toThrow(/credenciais/);
    await expect(assertBaseUrlSafe('https://api.example.com/v1?sig=abc')).rejects.toThrow(/credenciais/);
    await expect(assertBaseUrlSafe('https://api.example.com/v1#token')).rejects.toThrow(/credenciais/);
  });
  it('accepts a clean public HTTPS base URL and empty values', async () => {
    await expect(assertBaseUrlSafe('https://api.example.com/v1')).resolves.toBeUndefined();
    await expect(assertBaseUrlSafe(undefined)).resolves.toBeUndefined();
    await expect(assertBaseUrlSafe('')).resolves.toBeUndefined();
  });
  it('sanitizes legacy stored baseURLs for display', () => {
    expect(sanitizeBaseUrlForDisplay('https://user:pass@api.example.com/v1?api_key=x#f'))
      .toBe('https://api.example.com/v1');
    expect(sanitizeBaseUrlForDisplay('not a url')).toBeNull();
  });
});
