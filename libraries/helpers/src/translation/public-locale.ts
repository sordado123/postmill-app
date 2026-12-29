import type { SupportedLanguage } from './languages';

/**
 * Public pages are pt-BR only at Organicat launch (decisão do João,
 * 2026-12-28; translation comes later): the sales/landing page (`/conheca`),
 * the legal pages linked from it (`/termos`, `/privacidade`) and every
 * share link (`/share/*` — sales page, client portal, calendar and the
 * approval/review surfaces under it). On those routes the visitor's app
 * language cookie and `Accept-Language` must not leak in: a client opening
 * an approval link from a browser that once picked English (or Arabic,
 * which also flipped the document to RTL) got a mixed-language page,
 * because the hardcoded pt-BR surfaces ignored the cookie while the
 * `t()` surfaces obeyed it.
 *
 * Forcing is scoped to the Organicat deployment (`NEXT_PUBLIC_ORGANICAT_BR`);
 * a Postmill deployment keeps its 16-language public pages. The signed-in
 * app is untouched — the language cookie is never rewritten here, so
 * returning to the app restores the user's chosen language.
 */
const PUBLIC_PT_BR_SEGMENTS = [
  '/conheca',
  '/termos',
  '/privacidade',
  '/share',
] as const;

export const isPublicPtBrPath = (
  pathname: string | null | undefined
): boolean => {
  if (!pathname) return false;
  const path = pathname.replace(/\/+$/, '') || '/';
  return PUBLIC_PT_BR_SEGMENTS.some(
    (segment) => path === segment || path.startsWith(segment + '/')
  );
};

/** The language a public route must render in, or null to detect as usual. */
export const forcedPublicLanguage = (
  pathname: string | null | undefined,
  organicat: boolean
): SupportedLanguage | null =>
  organicat && isPublicPtBrPath(pathname) ? 'pt' : null;

/**
 * Document `lang` for a UI language: the catalog is `pt`, but the content
 * is Brazilian Portuguese, so the document must say `pt-BR` (screen
 * readers, hyphenation and search engines all key off this).
 */
export const htmlLangForLanguage = (language: string): string =>
  language === 'pt' ? 'pt-BR' : language;
