import { DEFAULT_LOCALE } from '@postmill-ai/helpers/branding';import { SUPPORTED_LANGUAGES } from '@postmill-ai/helpers/translation/languages';

export const fallbackLng = DEFAULT_LOCALE;
export const languages = [...SUPPORTED_LANGUAGES];

export const defaultNS = 'translation';
export const cookieName = 'i18next';
export const headerName = 'x-i18next-current-language';
