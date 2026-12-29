/** Product identity shared by server and client. Keep upstream attribution separate. */
export const ORGANICAT = process.env.NEXT_PUBLIC_ORGANICAT_BR === 'true';
export const PRODUCT_NAME = ORGANICAT ? 'Organicat' : 'Postmill';
export const DEFAULT_LOCALE = ORGANICAT ? 'pt' : 'en';
export const DEFAULT_TIMEZONE = ORGANICAT ? 'America/Sao_Paulo' : 'UTC';
export const PRODUCT_DESCRIPTION = ORGANICAT
  ? 'Organize marcas, crie conteúdo e gerencie sua operação orgânica.'
  : 'Create, schedule and manage your social content.';
export const SOURCE_URL = 'https://github.com/sordado123/postmill-app';

/**
 * Plan price in the deployment currency (audit frontend M10): Organicat
 * prices are BRL/pt-BR; a Postmill/Stripe deployment must never print R$.
 * Amount is in whole currency units (pricing table), not cents.
 */
export const formatPlanPrice = (amount: number): string =>
  new Intl.NumberFormat(ORGANICAT ? 'pt-BR' : 'en-US', {
    style: 'currency',
    currency: ORGANICAT ? 'BRL' : 'USD',
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);

export const productTitle = (english: string, portuguese: string) => PRODUCT_NAME + (english ? ' · ' + (ORGANICAT ? portuguese : english) : '');

export const localAsset = (value: string | undefined): string | null =>
  // Reject dot segments too (audit D-14): '/../x' and '/./x' are not plain
  // local asset paths even though they pass the character allowlist.
  value && /^\/(?!\/)[a-zA-Z0-9/_.-]+$/.test(value) && !value.split('/').some((part) => part === '.' || part === '..')
    ? value
    : null;
export const PRODUCT_LOGO_PATH = ORGANICAT ? localAsset(process.env.NEXT_PUBLIC_ORGANICAT_LOGO_PATH) : null;
export const PRODUCT_FAVICON_PATH = (ORGANICAT && localAsset(process.env.NEXT_PUBLIC_ORGANICAT_FAVICON_PATH)) || '/favicon.ico';
