import { describe, expect, it } from 'vitest';
import {
  forcedPublicLanguage,
  htmlLangForLanguage,
  isPublicPtBrPath,
} from './public-locale';

describe('public pt-BR routes', () => {
  it.each([
    '/conheca',
    '/conheca/',
    '/termos',
    '/privacidade',
    '/share/p/abc/minha-pagina',
    '/share/portal/token',
    '/share/calendar/token',
    '/share/design/token',
    '/share/analytics/token',
    '/share/campaign/token',
  ])('treats %s as a public pt-BR page', (path) => {
    expect(isPublicPtBrPath(path)).toBe(true);
    expect(forcedPublicLanguage(path, true)).toBe('pt');
  });

  it.each([
    '/',
    '/dashboard',
    '/auth',
    '/auth/login',
    '/conhecas',
    '/sharex/token',
    '/settings/team',
    '',
    null,
    undefined,
  ])('does not force a language on %s', (path) => {
    expect(isPublicPtBrPath(path)).toBe(false);
    expect(forcedPublicLanguage(path, true)).toBeNull();
  });

  it('never forces pt-BR outside the Organicat deployment', () => {
    expect(forcedPublicLanguage('/conheca', false)).toBeNull();
    expect(forcedPublicLanguage('/share/calendar/token', false)).toBeNull();
  });

  it('names Brazilian Portuguese in the document language', () => {
    expect(htmlLangForLanguage('pt')).toBe('pt-BR');
    expect(htmlLangForLanguage('en')).toBe('en');
    expect(htmlLangForLanguage('ar')).toBe('ar');
  });
});
