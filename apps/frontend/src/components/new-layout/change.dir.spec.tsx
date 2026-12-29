import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';

const cookie = vi.hoisted(() => ({ language: 'en' }));

vi.mock('react-use-cookie', () => ({
  default: () => [cookie.language],
}));

vi.mock('i18next', () => ({
  default: { resolvedLanguage: 'en' },
}));

const nav = vi.hoisted(() => ({ pathname: '/dashboard' }));

vi.mock('next/navigation', () => ({
  usePathname: () => nav.pathname,
}));

vi.mock('@postmill-ai/helpers/branding', () => ({
  ORGANICAT: true,
  DEFAULT_LOCALE: 'pt',
}));

import { ChangeDir } from './change.dir';

describe('ChangeDir', () => {
  beforeEach(() => {
    nav.pathname = '/dashboard';
    cookie.language = 'en';
    document.documentElement.removeAttribute('dir');
    document.documentElement.removeAttribute('lang');
  });

  it('synchronizes the document language with the cookie language', () => {
    cookie.language = 'fr';

    render(<ChangeDir />);

    expect(document.documentElement.getAttribute('lang')).toBe('fr');
    expect(document.documentElement.getAttribute('dir')).toBe('ltr');
  });

  it('keeps RTL direction independent of the document language', () => {
    cookie.language = 'ar';

    render(<ChangeDir />);

    expect(document.documentElement.getAttribute('lang')).toBe('ar');
    expect(document.documentElement.getAttribute('dir')).toBe('rtl');
  });

  it('falls back to the deployment default for an unsupported cookie language', () => {
    cookie.language = 'he';

    render(<ChangeDir />);

    // Unsupported cookie: falls through to the resolved UI language (en).
    expect(document.documentElement.getAttribute('lang')).toBe('en');
    expect(document.documentElement.getAttribute('dir')).toBe('ltr');
  });

  it('pins public pages to pt-BR/ltr despite an Arabic app cookie', () => {
    nav.pathname = '/share/calendar/token';
    cookie.language = 'ar';

    render(<ChangeDir />);

    expect(document.documentElement.getAttribute('lang')).toBe('pt-BR');
    expect(document.documentElement.getAttribute('dir')).toBe('ltr');
  });
});
