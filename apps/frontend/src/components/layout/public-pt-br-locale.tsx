'use client';

import { FC, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import i18next from 'i18next';
import { ORGANICAT } from '@postmill-ai/helpers/branding';
import {
  cookieName,
  fallbackLng,
} from '@postmill-ai/react/translation/i18n.config';
import {
  getLanguageDirection,
  normalizeSupportedLanguage,
} from '@postmill-ai/helpers/translation/languages';
import {
  forcedPublicLanguage,
  htmlLangForLanguage,
} from '@postmill-ai/helpers/translation/public-locale';

const cookieLanguage = () => {
  const match = document.cookie
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(cookieName + '='));
  return normalizeSupportedLanguage(
    match ? decodeURIComponent(match.slice(cookieName.length + 1)) : null
  );
};

/**
 * Pins public pages to pt-BR for the Organicat launch (2026-12-28).
 *
 * Full page loads are already pinned before first paint (proxy header +
 * i18next init `lng`); this guard covers in-app (SPA) navigation into a
 * public page from a signed-in surface running another language, and
 * restores that language on the way out. The preference cookie is never
 * rewritten, so the app keeps the user's chosen language.
 */
export const PublicPtBrLocale: FC = () => {
  const pathname = usePathname();

  useEffect(() => {
    if (!forcedPublicLanguage(pathname, ORGANICAT)) return;
    const previous =
      cookieLanguage() ||
      normalizeSupportedLanguage(i18next.resolvedLanguage) ||
      fallbackLng;
    if (normalizeSupportedLanguage(i18next.resolvedLanguage) !== 'pt') {
      void i18next.changeLanguage('pt');
    }
    document.documentElement.setAttribute('lang', 'pt-BR');
    document.documentElement.setAttribute('dir', 'ltr');
    return () => {
      if (previous !== 'pt') {
        void i18next.changeLanguage(previous);
        document.documentElement.setAttribute(
          'lang',
          htmlLangForLanguage(previous)
        );
        document.documentElement.setAttribute(
          'dir',
          getLanguageDirection(previous)
        );
      }
    };
  }, [pathname]);

  return null;
};
