import { describe, expect, it } from 'vitest';
import en from './locales/en/translation.json';
import pt from './locales/pt/translation.json';

// pt-BR is the principal/initial language: the main flows (auth, setup,
// channels, billing) must have real pt-BR copy, not English fallbacks.
const MAIN_FLOW_KEYS = [
  'platform_apps_title',
  'platform_app_active',
  'platform_app_missing',
  'disable',
  'enable',
  'billing_agency',
  'billing_intelligence',
  'billing_pilot',
  'billing_studio',
  'billing_card_free_trial',
  'billing_local_trial_expired',
  'billing_local_trial_finish',
  'billing_payer_name',
  'billing_payer_tax_id',
  'billing_payer_tax_id_invalid',
  'start_14_days_free_trial',
  'setup_ai_chat_subscription_warning',
  'setup_ai_key_help_link',
] as const;

describe('pt-BR main-flow catalog', () => {
  it.each(MAIN_FLOW_KEYS)('%s exists in pt and differs from en', (key) => {
    expect(pt[key as keyof typeof pt]).toBeTruthy();
    expect(pt[key as keyof typeof pt]).not.toBe(en[key as keyof typeof en]);
  });

  it('covers every en key', () => {
    const missing = Object.keys(en).filter((key) => !(key in pt));
    expect(missing).toEqual([]);
  });
});
