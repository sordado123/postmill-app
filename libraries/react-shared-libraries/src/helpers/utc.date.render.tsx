'use client';

import dayjs from 'dayjs';
// Every supported UI language needs its dayjs locale loaded, otherwise
// `.locale('de')` silently falls back to English month names (frontend
// low). Keep in sync with SUPPORTED_LANGUAGES.
import 'dayjs/locale/ar';
import 'dayjs/locale/de';
import 'dayjs/locale/es';
import 'dayjs/locale/fr';
import 'dayjs/locale/id';
import 'dayjs/locale/it';
import 'dayjs/locale/ja';
import 'dayjs/locale/ko';
import 'dayjs/locale/nl';
import 'dayjs/locale/pl';
import 'dayjs/locale/pt-br';
import 'dayjs/locale/ru';
import 'dayjs/locale/tr';
import 'dayjs/locale/vi';
import 'dayjs/locale/zh-cn';
import { DEFAULT_LOCALE } from '@postmill-ai/helpers/branding';
import utc from 'dayjs/plugin/utc';
import localizedFormat from 'dayjs/plugin/localizedFormat';
import i18next from 'i18next';
import { FC, useEffect, useState } from 'react';
import { normalizeSupportedLanguage } from '@postmill-ai/helpers/translation/languages';
dayjs.extend(utc);
dayjs.extend(localizedFormat);
export const UtcToLocalDateRender: FC<{
  date: string;
  format: string;
}> = (props) => {
  const { date, format } = props;
  // Subscribe to language changes so dates re-render in the new locale
  // (singleton, not useTranslation: some hosts render outside a provider).
  const [, setLanguageTick] = useState(0);
  useEffect(() => {
    const onChange = () => setLanguageTick((tick) => tick + 1);
    i18next.on('languageChanged', onChange);
    return () => {
      i18next.off('languageChanged', onChange);
    };
  }, []);
  // Dayjs's global locale is only set when the calendar mounts, so format on an
  // instance pinned to the UI language instead. Otherwise `L`/`MMM` patterns
  // render English month names on every other page.
  const locale =
    normalizeSupportedLanguage(i18next.resolvedLanguage || i18next.language) ||
    DEFAULT_LOCALE;
  const parsed = dayjs.utc(date);
  // Never render the literal "Invalid Date" to users.
  if (!parsed.isValid()) return <>—</>;
  const dayjsLocale =
    locale === 'pt' ? 'pt-br' : locale === 'zh' ? 'zh-cn' : locale;
  return <>{parsed.local().locale(dayjsLocale).format(format)}</>;
};
