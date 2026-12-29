import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';

const state = vi.hoisted(() => ({
  pathname: '/share/calendar/token',
  resolvedLanguage: 'en',
  changeLanguage: vi.fn(async (language: string) => {
    state.resolvedLanguage = language;
  }),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => state.pathname,
}));

vi.mock('i18next', () => ({
  default: {
    get resolvedLanguage() {
      return state.resolvedLanguage;
    },
    changeLanguage: state.changeLanguage,
  },
}));

vi.mock('@postmill-ai/helpers/branding', () => ({
  ORGANICAT: true,
  DEFAULT_LOCALE: 'pt',
}));

import { PublicPtBrLocale } from './public-pt-br-locale';

describe('PublicPtBrLocale', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.pathname = '/share/calendar/token';
    state.resolvedLanguage = 'en';
    document.cookie = 'i18next=en;path=/';
    document.documentElement.removeAttribute('lang');
    document.documentElement.removeAttribute('dir');
  });

  it('forces pt-BR on a public page without rewriting the cookie', () => {
    render(<PublicPtBrLocale />);

    expect(state.changeLanguage).toHaveBeenCalledWith('pt');
    expect(document.documentElement.getAttribute('lang')).toBe('pt-BR');
    expect(document.documentElement.getAttribute('dir')).toBe('ltr');
    expect(document.cookie).toContain('i18next=en');
  });

  it('restores the app language when leaving the public page', () => {
    const { unmount } = render(<PublicPtBrLocale />);
    state.changeLanguage.mockClear();

    unmount();

    expect(state.changeLanguage).toHaveBeenCalledWith('en');
    expect(document.documentElement.getAttribute('lang')).toBe('en');
  });

  it('does nothing on signed-in app routes', () => {
    state.pathname = '/dashboard';

    render(<PublicPtBrLocale />);

    expect(state.changeLanguage).not.toHaveBeenCalled();
    expect(document.documentElement.getAttribute('lang')).toBeNull();
  });
});
