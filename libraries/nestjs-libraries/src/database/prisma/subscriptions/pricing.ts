export interface PlanInterface {
  current: 'STARTER' | 'PRO' | 'TEAM' | 'AGENCY';
  month_price: number;
  year_price: number;
  channel: number;
  posts_per_month: number;
  team_members: number;
  brand_kits: number;
  campaigns: boolean;
  /** Approval workflow (Organicat: Profissional+). */
  approvals: boolean;
  /** PDF reports (Organicat: Agência+). */
  pdf_reports: boolean;
  /** External client approval link (Organicat: Agência+). */
  external_link: boolean;
  /** Inteligência e estratégia F5 (Organicat decision 2026-12-28: Profissional+). */
  intelligence: boolean;
  /** Piloto automático F7 (Organicat decision 2026-12-28: Profissional+). */
  pilot: boolean;
  /** Estúdio de produção F6 (Organicat decision 2026-12-28: Agência+). */
  studio: boolean;
  /**
   * Agência/multicliente F8 (Organicat decision 2026-12-28: Agência+):
   * consolidated multi-client overview + client portal. Single-brand
   * commerce core (CRM, interactions, sales pages, experiments, sales
   * import, rules, personalization) is NOT behind this flag.
   */
  agency: boolean;
  api: boolean;
  mcp: boolean;
  webhooks: number;
  competitors: number;
  analytics_retention_days: number;
  video_exports: number;
  storage_gb: number;
  byo_storage: boolean;
  priority: boolean;
}

export interface PricingInterface {
  [key: string]: PlanInterface;
}

export const SELF_HOST_PLAN = 'AGENCY';

/**
 * Organicat plan catalog (F1-01) — single source of truth for prices/quotas.
 * Prices are BRL (month_price/year_price in whole reais; adapters receive
 * centavos via PaymentsService). Tier keys stay STARTER/PRO/TEAM/AGENCY for
 * schema/kernel compatibility; display names are the Brazilian plan names.
 * Yearly = 10x monthly (two months free), sold from launch — decided by
 * João on 2026-12-28, together with the Agência/Agência+ posts/month
 * quotas (3,000 / 10,000). No env gate: YEARLY is a normal period.
 */
export const PLAN_CURRENCY = 'brl';

export const PLAN_DISPLAY_NAMES: Record<PlanInterface['current'], string> = {
  STARTER: 'Essencial',
  PRO: 'Profissional',
  TEAM: 'Agência',
  AGENCY: 'Agência+',
};

/** Trial length in days, no card up front (Organicat commercial contract). */
export const TRIAL_DAYS = 14;

/** Dunning grace in days before suspension (Organicat commercial contract). */
export const GRACE_PERIOD_DAYS = 5;

export type AddonType =
  | 'storage'
  | 'video_exports'
  | 'channels'
  | 'team_seats'
  | 'posts'
  | 'brand_kits'
  | 'webhooks'
  | 'competitors';

/** Subscription `extra*` column holding the purchased amount for an add-on. */
export type AddonExtraColumn =
  | 'extraStorageGb'
  | 'extraVideoExports'
  | 'extraChannels'
  | 'extraTeamMembers'
  | 'extraPosts'
  | 'extraBrandKits'
  | 'extraWebhooks'
  | 'extraCompetitors';

/** Numeric PlanInterface limit an add-on raises. */
export type AddonLimitKey =
  | 'storage_gb'
  | 'video_exports'
  | 'channel'
  | 'team_members'
  | 'posts_per_month'
  | 'brand_kits'
  | 'webhooks'
  | 'competitors';

export interface AddonDefinition {
  column: AddonExtraColumn;
  limitKey: AddonLimitKey;
  productName: string;
  packSizeEnv: string;
  defaultPackSize: number;
  priceCentsEnv: string;
  defaultPriceCents: number;
}

export const ADDONS = {
  storage: {
    column: 'extraStorageGb',
    limitKey: 'storage_gb',
    productName: 'Organicat Extra Storage',
    packSizeEnv: 'ADDON_STORAGE_GB_PER_PACK',
    defaultPackSize: 25,
    priceCentsEnv: 'ADDON_STORAGE_PRICE_CENTS',
    defaultPriceCents: 1900,
  },
  video_exports: {
    column: 'extraVideoExports',
    limitKey: 'video_exports',
    productName: 'Organicat Extra Video Exports',
    packSizeEnv: 'ADDON_VIDEO_EXPORTS_PER_PACK',
    defaultPackSize: 50,
    priceCentsEnv: 'ADDON_VIDEO_EXPORTS_PRICE_CENTS',
    defaultPriceCents: 1900,
  },
  channels: {
    column: 'extraChannels',
    limitKey: 'channel',
    productName: 'Organicat Extra Channels',
    packSizeEnv: 'ADDON_CHANNELS_PER_PACK',
    defaultPackSize: 5,
    priceCentsEnv: 'ADDON_CHANNELS_PRICE_CENTS',
    defaultPriceCents: 1900,
  },
  team_seats: {
    column: 'extraTeamMembers',
    limitKey: 'team_members',
    productName: 'Organicat Extra Team Seats',
    packSizeEnv: 'ADDON_TEAM_SEATS_PER_PACK',
    defaultPackSize: 5,
    priceCentsEnv: 'ADDON_TEAM_SEATS_PRICE_CENTS',
    defaultPriceCents: 1500,
  },
  posts: {
    column: 'extraPosts',
    limitKey: 'posts_per_month',
    productName: 'Organicat Extra Posts',
    packSizeEnv: 'ADDON_POSTS_PER_PACK',
    defaultPackSize: 500,
    priceCentsEnv: 'ADDON_POSTS_PRICE_CENTS',
    defaultPriceCents: 900,
  },
  brand_kits: {
    column: 'extraBrandKits',
    limitKey: 'brand_kits',
    productName: 'Organicat Extra Brand Kits',
    packSizeEnv: 'ADDON_BRAND_KITS_PER_PACK',
    defaultPackSize: 5,
    priceCentsEnv: 'ADDON_BRAND_KITS_PRICE_CENTS',
    defaultPriceCents: 900,
  },
  webhooks: {
    column: 'extraWebhooks',
    limitKey: 'webhooks',
    productName: 'Organicat Extra Webhooks',
    packSizeEnv: 'ADDON_WEBHOOKS_PER_PACK',
    defaultPackSize: 10,
    priceCentsEnv: 'ADDON_WEBHOOKS_PRICE_CENTS',
    defaultPriceCents: 900,
  },
  competitors: {
    column: 'extraCompetitors',
    limitKey: 'competitors',
    productName: 'Organicat Extra Competitors',
    packSizeEnv: 'ADDON_COMPETITORS_PER_PACK',
    defaultPackSize: 10,
    priceCentsEnv: 'ADDON_COMPETITORS_PRICE_CENTS',
    defaultPriceCents: 900,
  },
} as const satisfies Record<AddonType, AddonDefinition>;

export function addonPackSize(type: AddonType): number {
  const { packSizeEnv, defaultPackSize } = ADDONS[type];
  const parsed = Number(process.env[packSizeEnv]);
  // Unset (NaN), zero, negative, or garbage env → documented default, never
  // NaN/0 propagating into limit math.
  return Number.isFinite(parsed) && parsed > 0 ? parsed : defaultPackSize;
}

/**
 * Server-side only: in a browser bundle dynamic `process.env` reads are not
 * inlined, so this silently returns the default. Frontend must use the
 * statically-referenced NEXT_PUBLIC_ADDON_* mirrors instead.
 */
export function addonPriceCents(type: AddonType): number {
  const { priceCentsEnv, defaultPriceCents } = ADDONS[type];
  const parsed = Number(process.env[priceCentsEnv]);
  // Same guard — a $0 or NaN Stripe price must never be created.
  return Number.isFinite(parsed) && parsed > 0 ? parsed : defaultPriceCents;
}

export const pricing: PricingInterface = {
  STARTER: {
    current: 'STARTER',
    month_price: 49,
    year_price: 490,
    channel: 3,
    posts_per_month: 100,
    team_members: 1,
    brand_kits: 0,
    campaigns: false,
    approvals: false,
    pdf_reports: false,
    external_link: false,
    intelligence: false,
    pilot: false,
    studio: false,
    agency: false,
    api: false,
    mcp: false,
    webhooks: 1,
    competitors: 1,
    analytics_retention_days: 180,
    video_exports: 15,
    storage_gb: 2,
    byo_storage: false,
    priority: false,
  },
  PRO: {
    current: 'PRO',
    month_price: 149,
    year_price: 1490,
    channel: 10,
    posts_per_month: 1000,
    team_members: 3,
    brand_kits: 2,
    campaigns: true,
    approvals: true,
    pdf_reports: false,
    external_link: false,
    intelligence: true,
    pilot: true,
    studio: false,
    agency: false,
    api: true,
    mcp: true,
    webhooks: 5,
    competitors: 5,
    analytics_retention_days: 548,
    video_exports: 60,
    storage_gb: 20,
    byo_storage: false,
    priority: false,
  },
  TEAM: {
    current: 'TEAM',
    month_price: 399,
    year_price: 3990,
    channel: 30,
    posts_per_month: 3000,
    team_members: 10,
    brand_kits: 10,
    campaigns: true,
    approvals: true,
    pdf_reports: true,
    external_link: true,
    intelligence: true,
    pilot: true,
    studio: true,
    agency: true,
    api: true,
    mcp: true,
    webhooks: 20,
    competitors: 20,
    analytics_retention_days: 548,
    video_exports: 200,
    storage_gb: 100,
    byo_storage: true,
    priority: false,
  },
  AGENCY: {
    current: 'AGENCY',
    month_price: 799,
    year_price: 7990,
    channel: 100,
    posts_per_month: 10000,
    team_members: 25,
    brand_kits: 1000000,
    campaigns: true,
    approvals: true,
    pdf_reports: true,
    external_link: true,
    intelligence: true,
    pilot: true,
    studio: true,
    agency: true,
    api: true,
    mcp: true,
    webhooks: 1000000,
    competitors: 50,
    analytics_retention_days: 548,
    video_exports: 600,
    storage_gb: 300,
    byo_storage: true,
    priority: true,
  },
};

// Enable the card-free signup trial in the Organicat deployment.
// Audit billing M10: read dynamically (like billingEnabled()) instead of
// freezing at module load, so backend and frontend cannot diverge when the
// env is set after import (tests, late-bound deployment config). The
// exported const stays for existing importers; new code should call
// isOrganicatBR().
export function isOrganicatBR(): boolean {
  return process.env.NEXT_PUBLIC_ORGANICAT_BR === 'true';
}
export const organicatBR = isOrganicatBR();
