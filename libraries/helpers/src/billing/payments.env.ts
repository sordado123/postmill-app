/**
 * Payment-provider env truth — pure and isomorphic so it can be evaluated in
 * leaf services, Inngest activities, MCP tools and Next.js server layouts that
 * have no access to the ProviderKernel.
 *
 * `billingEnabled()` is the billing master switch (it used to be
 * `!!process.env.STRIPE_PUBLISHABLE_KEY`). A provider is *configured* when its
 * `enabledBy` key is set; the rest of `required` is validated at boot with a
 * warning. Exception (audit H6): a provider flagged `requiresCompleteConfig`
 * (Asaas) is only configured with EVERY `required` key — selling with an API
 * key but no webhook token would take payment and never grant access, so it
 * fails closed instead. Reads `process.env` on every call — no caching —
 * because specs and the self-host docs rely on toggling the key at runtime.
 *
 * Kept in lockstep with the registered kernel modules by
 * `apps/backend/src/__tests__/payments-env-lockstep.spec.ts`. Adding a payment
 * provider means adding a row here AND a kernel module.
 */

export type PaymentsCheckoutMode = 'hosted' | 'embedded' | 'native';

export interface PaymentProviderEnv {
  /** The single key whose presence enables the provider. */
  enabledBy: string;
  /** Every key the adapter reads (`enabledBy` included). */
  required: readonly string[];
  checkoutMode: PaymentsCheckoutMode;
  /** Browser-safe key exposed to the checkout UI. */
  publicKeyEnv?: string;
  displayName: string;
  /**
   * Fail closed: configured only when every `required` key is set, not just
   * `enabledBy`. Asaas needs this — without the webhook token checkout would
   * sell and every webhook would 401, so the payer never gets access.
   */
  requiresCompleteConfig?: boolean;
}

export const PAYMENT_PROVIDER_ENV = {
  stripe: {
    enabledBy: 'STRIPE_PUBLISHABLE_KEY',
    required: ['STRIPE_PUBLISHABLE_KEY', 'STRIPE_SECRET_KEY', 'STRIPE_SIGNING_KEY'],
    checkoutMode: 'embedded',
    publicKeyEnv: 'STRIPE_PUBLISHABLE_KEY',
    displayName: 'Stripe',
  },
  asaas: {
    enabledBy: 'ASAAS_API_KEY',
    required: ['ASAAS_API_KEY', 'ASAAS_WEBHOOK_TOKEN'],
    checkoutMode: 'hosted',
    displayName: 'Asaas',
    requiresCompleteConfig: true,
  },
  paypal: {
    enabledBy: 'PAYPAL_CLIENT_ID',
    required: ['PAYPAL_CLIENT_ID', 'PAYPAL_CLIENT_SECRET', 'PAYPAL_WEBHOOK_ID'],
    checkoutMode: 'hosted',
    publicKeyEnv: 'PAYPAL_CLIENT_ID',
    displayName: 'PayPal',
  },
  apple: {
    enabledBy: 'APPLE_IAP_BUNDLE_ID',
    required: ['APPLE_IAP_BUNDLE_ID', 'APPLE_IAP_ISSUER_ID', 'APPLE_IAP_KEY_ID', 'APPLE_IAP_PRIVATE_KEY', 'APPLE_IAP_APP_APPLE_ID'],
    checkoutMode: 'native',
    displayName: 'App Store',
  },
  google: {
    enabledBy: 'GOOGLE_PLAY_PACKAGE_NAME',
    required: ['GOOGLE_PLAY_PACKAGE_NAME', 'GOOGLE_PLAY_SERVICE_ACCOUNT_JSON'],
    checkoutMode: 'native',
    displayName: 'Google Play',
  },
} as const satisfies Record<string, PaymentProviderEnv>;

export type PaymentProviderId = keyof typeof PAYMENT_PROVIDER_ENV;

/** Widened row view — the `as const` table narrows literals too far for comparisons. */
export function paymentProviderEnv(id: PaymentProviderId): PaymentProviderEnv {
  return PAYMENT_PROVIDER_ENV[id];
}

export const PAYMENT_PROVIDER_IDS = Object.keys(PAYMENT_PROVIDER_ENV) as PaymentProviderId[];

export function isPaymentProviderId(value: string): value is PaymentProviderId {
  return Object.prototype.hasOwnProperty.call(PAYMENT_PROVIDER_ENV, value);
}

type Env = Record<string, string | undefined>;

/** A whitespace-only value is not configured (audit D-14). */
const hasEnvValue = (env: Env, key: string): boolean => !!(env[key] || '').trim();

/**
 * `ASAAS_ENV` unset means production (documented default); a set value must be
 * exactly `production` or `sandbox`. Anything else (a typo like `sandbx`)
 * must fail closed — never silently fall through to the live API, where a
 * test the operator believed was sandbox would charge for real.
 */
export function isValidAsaasEnv(env: Env = process.env): boolean {
  const raw = (env.ASAAS_ENV || '').trim().toLowerCase();
  return raw === '' || raw === 'production' || raw === 'sandbox';
}

export function isPaymentProviderConfigured(id: PaymentProviderId, env: Env = process.env): boolean {
  const row = paymentProviderEnv(id);
  if (!hasEnvValue(env, row.enabledBy)) {
    return false;
  }
  if (row.requiresCompleteConfig && row.required.some((key) => !hasEnvValue(env, key))) {
    return false;
  }
  if (id === 'asaas' && !isValidAsaasEnv(env)) {
    return false;
  }
  return true;
}

/** Configured providers in table order (stripe first — the tie-break for an ambiguous default). */
export function configuredPaymentProviders(env: Env = process.env): PaymentProviderId[] {
  return PAYMENT_PROVIDER_IDS.filter((id) => isPaymentProviderConfigured(id, env));
}

/** Organicat BR deployment flag (card-free trial + BRL catalog). */
export function organicatBrEnabled(env: Env = process.env): boolean {
  return env.NEXT_PUBLIC_ORGANICAT_BR === 'true';
}

/**
 * Billing master switch: at least one payment provider is configured, or
 * the Organicat BR flag is on (trial/gating run before the Asaas account
 * exists — audit billing M10: that state must be loud at boot and
 * consistent in publicConfig, never a silent read-only trap).
 */
export function billingEnabled(env: Env = process.env): boolean {
  return organicatBrEnabled(env) || configuredPaymentProviders(env).length > 0;
}

/** True when billing is on by flag alone, with no way to take payment. */
export function billingEnabledWithoutProvider(env: Env = process.env): boolean {
  return organicatBrEnabled(env) && configuredPaymentProviders(env).length === 0;
}

/**
 * `required` keys missing although the enabling key is set — surfaced as a
 * boot warning. Keyed on `enabledBy`, not on configured: an Asaas key without
 * its webhook token is NOT configured (fail closed), and the operator still
 * needs the warning naming what is missing. An invalid `ASAAS_ENV` is
 * reported the same way.
 */
export function missingPaymentProviderKeys(id: PaymentProviderId, env: Env = process.env): string[] {
  const row = paymentProviderEnv(id);
  if (!hasEnvValue(env, row.enabledBy)) {
    return [];
  }
  const missing = row.required.filter((key) => !hasEnvValue(env, key));
  if (id === 'asaas' && !isValidAsaasEnv(env)) {
    missing.push('ASAAS_ENV (must be "production" or "sandbox")');
  }
  return missing;
}

export type DefaultWebProviderReason = 'explicit' | 'single' | 'ambiguous' | 'none' | 'invalid';

export interface DefaultWebProviderResolution {
  providerId: PaymentProviderId | null;
  reason: DefaultWebProviderReason;
  /** Human-readable detail for the boot log on `ambiguous` / `invalid`. */
  detail?: string;
}

/**
 * Which provider serves web checkout.
 * - `PAYMENTS_PROVIDER` set → must name a configured, non-native provider
 *   (`invalid` otherwise, and then the unset rules apply as the fallback).
 *   The id is case-insensitive; a qualified `stripe@v1` version must look
 *   like `v<digits>` — `stripe@anything` is invalid, not silently ignored
 *   (audit D-14).
 * - unset, exactly one configured web provider → `single`.
 * - unset, several → `ambiguous` + deterministic pick (table order: stripe first).
 * - none → `none`.
 * A qualified id (`stripe@v1`) is accepted; the version part is ignored here.
 */
export function resolveDefaultWebPaymentProvider(env: Env = process.env): DefaultWebProviderResolution {
  const web = configuredPaymentProviders(env).filter(
    (id) => paymentProviderEnv(id).checkoutMode !== 'native',
  );
  const raw = (env.PAYMENTS_PROVIDER || '').trim();
  const fallback = (): DefaultWebProviderResolution => {
    if (web.length === 0) {
      return { providerId: null, reason: 'none' };
    }
    if (web.length === 1) {
      return { providerId: web[0], reason: 'single' };
    }
    return {
      providerId: web[0],
      reason: 'ambiguous',
      detail: `Several payment providers are configured (${web.join(', ')}) and PAYMENTS_PROVIDER is unset — defaulting web checkout to ${web[0]}.`,
    };
  };

  if (!raw) {
    return fallback();
  }
  const [requestedRaw, version, ...extra] = raw.split('@');
  const requested = requestedRaw.trim().toLowerCase();
  if (extra.length || (version !== undefined && !/^v\d+$/.test(version.trim()))) {
    return { ...fallback(), reason: 'invalid', detail: `PAYMENTS_PROVIDER=${raw} has an invalid version suffix (expected e.g. stripe@v1).` };
  }
  if (!isPaymentProviderId(requested)) {
    return { ...fallback(), reason: 'invalid', detail: `PAYMENTS_PROVIDER=${raw} is not a known payment provider.` };
  }
  if (paymentProviderEnv(requested).checkoutMode === 'native') {
    return {
      ...fallback(),
      reason: 'invalid',
      detail: `PAYMENTS_PROVIDER=${raw} is a native (app-store) provider and cannot serve web checkout.`,
    };
  }
  if (!isPaymentProviderConfigured(requested, env)) {
    const missing = missingPaymentProviderKeys(requested, env);
    return {
      ...fallback(),
      reason: 'invalid',
      detail: missing.length
        ? `PAYMENTS_PROVIDER=${raw} but ${missing.join(', ')} ${missing.length === 1 ? 'is' : 'are'} not set correctly.`
        : `PAYMENTS_PROVIDER=${raw} but ${PAYMENT_PROVIDER_ENV[requested].enabledBy} is not set.`,
    };
  }
  return { providerId: requested, reason: 'explicit' };
}

export type DefaultNativeProviderReason = 'single' | 'ambiguous' | 'none';

export interface DefaultNativeProviderResolution {
  providerId: PaymentProviderId | null;
  reason: DefaultNativeProviderReason;
  detail?: string;
}

/**
 * The app-store provider a never-subscribed org is shown when no web provider
 * exists (native-only deployments). Table order (apple first) breaks a tie —
 * harmless, since only `checkoutMode` drives the UI until the org subscribes.
 */
export function resolveDefaultNativePaymentProvider(env: Env = process.env): DefaultNativeProviderResolution {
  const native = configuredPaymentProviders(env).filter(
    (id) => paymentProviderEnv(id).checkoutMode === 'native',
  );
  if (native.length === 0) {
    return { providerId: null, reason: 'none' };
  }
  if (native.length === 1) {
    return { providerId: native[0], reason: 'single' };
  }
  return {
    providerId: native[0],
    reason: 'ambiguous',
    detail: `Several app-store payment providers are configured (${native.join(', ')}); never-subscribed organizations see ${native[0]}'s store copy.`,
  };
}

export interface PublicPaymentProviderConfig {
  providerId: PaymentProviderId;
  displayName: string;
  checkoutMode: PaymentsCheckoutMode;
  publicKey?: string;
}

export interface PublicPaymentsConfig {
  enabled: boolean;
  defaultProvider: PaymentProviderId | null;
  providers: PublicPaymentProviderConfig[];
}

/** Browser-safe snapshot: no secret ever leaves this function. */
export function publicPaymentsConfig(env: Env = process.env): PublicPaymentsConfig {
  const providers = configuredPaymentProviders(env).map((id) => {
    const row = paymentProviderEnv(id);
    return {
      providerId: id,
      displayName: row.displayName,
      checkoutMode: row.checkoutMode,
      ...(row.publicKeyEnv ? { publicKey: (env[row.publicKeyEnv] || '').trim() } : {}),
    };
  });
  return {
    // Consistent with billingEnabled() (audit M10): the flag-only state
    // reports enabled with no providers, so the UI shows the trial/
    // read-only state instead of pretending billing is off.
    enabled: billingEnabled(env),
    defaultProvider: resolveDefaultWebPaymentProvider(env).providerId,
    providers,
  };
}
