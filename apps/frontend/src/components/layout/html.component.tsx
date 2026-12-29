'use client';
import { FC, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useTranslationSettings } from '@postmill-ai/react/translation/get.transation.service.client';
import { fallbackLng } from '@postmill-ai/react/translation/i18n.config';
import { ORGANICAT } from '@postmill-ai/helpers/branding';
import { normalizeSupportedLanguage } from '@postmill-ai/helpers/translation/languages';
import {
  forcedPublicLanguage,
  htmlLangForLanguage,
} from '@postmill-ai/helpers/translation/public-locale';

const resolveLanguage = (language: string | undefined) =>
  normalizeSupportedLanguage(language) || fallbackLng;

export const HtmlComponent: FC = () => {
  const settings = useTranslationSettings();
  const pathname = usePathname();
  const [dir, setDir] = useState(settings.dir());
  const [language, setLanguage] = useState(
    resolveLanguage(settings.resolvedLanguage)
  );

  useEffect(() => {
    const handler = (lng: string) => {
      setDir(settings.dir());
      setLanguage(resolveLanguage(lng));
    };
    settings.on('languageChanged', handler);

    return () => {
      settings.off('languageChanged', handler);
    };
  }, [settings]);

  // Organicat (modelo B) is light-only. The server layout already renders
  // `light`; this keeps the body class and the `mode` cookie in agreement
  // even if a stale dark cookie (or a toggle mounted elsewhere) disagrees.
  useEffect(() => {
    if (!ORGANICAT) return;
    document.body.classList.remove('dark');
    document.body.classList.add('light');
    if (!/(?:^|;\s*)mode=light(?:;|$)/.test(document.cookie)) {
      document.cookie = 'mode=light; path=/; max-age=31536000; samesite=lax';
    }
  }, [pathname]);

  useEffect(() => {
    const htmlElement = document.querySelector('html');
    if (!htmlElement) return;
    // Public pages are pt-BR only at Organicat launch: never let a stale
    // app language (or its RTL direction) overwrite the document lang
    // there, even before the public-locale guard finishes switching.
    if (forcedPublicLanguage(pathname, ORGANICAT)) {
      htmlElement.setAttribute('dir', 'ltr');
      htmlElement.setAttribute('lang', 'pt-BR');
      return;
    }
    htmlElement.setAttribute('dir', dir);
    htmlElement.setAttribute('lang', htmlLangForLanguage(language));
  }, [dir, language, pathname]);

  return null;
};
