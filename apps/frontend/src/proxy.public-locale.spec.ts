import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@postmill-ai/helpers/branding', () => ({
  ORGANICAT: true,
  DEFAULT_LOCALE: 'pt',
}));

vi.mock('@postmill-ai/helpers/utils/internal.fetch', () => ({
  internalFetch: vi.fn(async () => ({ json: async () => ({ id: 'org-9' }) })),
}));

import { proxy } from './proxy';

describe('proxy public pt-BR locale (Organicat)', () => {
  beforeEach(() => {
    process.env.FRONTEND_URL = 'https://app.example.com';
    process.env.BACKEND_INTERNAL_URL = 'http://backend.internal:3000/';
  });

  it.each([
    '/conheca',
    '/termos',
    '/privacidade',
    '/share/p/abc/pagina',
    '/share/portal/token',
    '/share/calendar/token',
    '/share/design/token',
  ])('forces pt on %s despite an English app cookie', async (pathname) => {
    const request = new NextRequest(`https://app.example.com${pathname}`, {
      headers: { 'accept-language': 'en-US,en;q=0.9' },
    });
    request.cookies.set('i18next', 'en');

    const response = await proxy(request);

    expect(response.status).toBe(200);
    expect(response.headers.get('i18next')).toBe('pt');
    // The preference cookie is never rewritten: the app keeps English.
    expect(response.headers.get('set-cookie')).toBeNull();
  });

  it('starts a first visit in pt-BR despite an English browser', async () => {
    const request = new NextRequest('https://app.example.com/auth/login', {
      headers: { 'accept-language': 'en-US,en;q=0.9' },
    });

    const response = await proxy(request);

    expect(response.headers.get('i18next')).toBe('pt');
  });

  it('keeps the cookie language on signed-in app routes', async () => {
    const request = new NextRequest('https://app.example.com/dashboard');
    request.cookies.set('auth', 'session');
    request.cookies.set('i18next', 'en');

    const response = await proxy(request);

    expect(response.headers.get('i18next')).toBe('en');
  });
});
