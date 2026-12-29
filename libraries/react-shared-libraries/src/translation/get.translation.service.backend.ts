import i18next, { translationReady } from './i18next';
import { fallbackLng, cookieName, headerName } from './i18n.config';
import { normalizeSupportedLanguage } from '@postmill-ai/helpers/translation/languages';

export async function getT(ns?: string, options?: any) {
  await translationReady;
  if (ns && !i18next.hasLoadedNamespace(ns)) await i18next.loadNamespaces(ns);
  let language = normalizeSupportedLanguage(options?.lng);
  if (!language) {
    try {
      const { cookies, headers } = await import('next/headers');
      const [cookieStore, requestHeaders] = await Promise.all([cookies(), headers()]);
      language = normalizeSupportedLanguage(cookieStore.get(cookieName)?.value)
        || normalizeSupportedLanguage(requestHeaders.get(headerName));
    } catch { /* Renderers outside a Next request use the deployment default. */ }
  }
  return i18next.getFixedT(language || fallbackLng, Array.isArray(ns) ? ns[0] : ns, options?.keyPrefix);
}
