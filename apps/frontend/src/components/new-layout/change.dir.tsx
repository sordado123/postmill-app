'use client';

import useCookie from 'react-use-cookie';
import {
  cookieName,
  fallbackLng,
} from '@postmill-ai/react/translation/i18n.config';
import {
  getLanguageDirection,
  normalizeSupportedLanguage,
} from '@postmill-ai/helpers/translation/languages';
import { ORGANICAT } from '@postmill-ai/helpers/branding';
import {
  forcedPublicLanguage,
  htmlLangForLanguage,
} from '@postmill-ai/helpers/translation/public-locale';
import i18next from 'i18next';
import { usePathname } from 'next/navigation';
import { FC, useEffect } from 'react';

export const ChangeDir: FC = () => {
  const pathname = usePathname();
  const currentLanguage = i18next.resolvedLanguage || fallbackLng;
  const [cookieLanguage] = useCookie(
    cookieName,
    currentLanguage || fallbackLng
  );
  // Public pages are pt-BR only at Organicat launch: the app language
  // cookie must not flip their document language/direction.
  const language =
    forcedPublicLanguage(pathname, ORGANICAT) ||
    normalizeSupportedLanguage(cookieLanguage) ||
    normalizeSupportedLanguage(currentLanguage) ||
    fallbackLng;

  useEffect(() => {
    document.documentElement.setAttribute('dir', getLanguageDirection(language));
    document.documentElement.setAttribute('lang', htmlLangForLanguage(language));
  }, [language]);

  return null;
};
