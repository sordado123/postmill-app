import i18next from 'i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import resourcesToBackend from 'i18next-resources-to-backend';
import { initReactI18next } from 'react-i18next/initReactI18next';
import { fallbackLng, languages, defaultNS } from './i18n.config';
import { ORGANICAT } from '@postmill-ai/helpers/branding';
import { forcedPublicLanguage } from '@postmill-ai/helpers/translation/public-locale';
const runsOnServerSide = typeof window === 'undefined';

// Public pages are pt-BR only at Organicat launch: on a public route the
// initial language is pinned before first paint, so the detector never
// reads the app language cookie (an explicit `lng` skips detection) and
// the approval/calendar surfaces cannot flash or settle in English.
// Server-side there is no pathname here; the proxy pins the language
// header instead and SSR falls back to the deployment default (pt).
const publicLanguage = runsOnServerSide
  ? null
  : forcedPublicLanguage(window.location.pathname, ORGANICAT);

export const translationReady = i18next
  .use(initReactI18next)
  .use(LanguageDetector)
  .use(
    resourcesToBackend((language: any, namespace: any) => {
      return import(`./locales/${language}/${namespace}.json`);
    })
  )
  .init({
    supportedLngs: languages,
    fallbackLng,
    lng: publicLanguage ?? undefined,
    fallbackNS: defaultNS,
    defaultNS,
    interpolation: { escapeValue: false },
    detection: {
      // Only an explicit choice (cookie) overrides the deployment default:
      // in Organicat a first visit starts in pt-BR even from an English
      // browser, instead of inheriting Accept-Language/navigator.
      order: ['cookie'],
    },
    // Server-side preload ONLY the default locale (pt in Organicat,
    // ~0.6MB). Preloading all 16 locales cost ~10.4MB of JSON per server
    // boot/render graph; every other language still loads on demand via
    // resourcesToBackend when detected/selected (changeLanguage), with
    // fallbackLng covering the first paint until its chunk arrives.
    preload: runsOnServerSide ? [fallbackLng] : [],
  });

export default i18next;
