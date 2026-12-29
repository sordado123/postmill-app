import { createHash, timingSafeEqual } from 'node:crypto';
import { metadata as providerMetadata } from './metadata';
import { quoteProration } from './proration';
import {
  NormalizedPaymentEvent,
  NormalizedSubscriptionState,
  PaymentsCancelResult,
  PaymentsCapability,
  PaymentsCapabilityFlags,
  PaymentsCharge,
  PaymentsCheckoutRequest,
  PaymentsCheckoutResult,
  PaymentsPlanChangeRequest,
  PaymentsPlanChangeResult,
  PaymentsPeriod,
  PaymentsPublicConfig,
  PaymentsResumeContext,
  PaymentsSubscriptionStatus,
  PaymentsTier,
  PaymentsUnsupportedOperationError,
  PaymentsWebhookInput,
  PaymentsWebhookVerificationError,
  ProviderModule,
  ProviderRuntimeContext,
  SafeFetchPort,
  WebhookReceipt,
  planUnitAmountCents,
} from '@postmill-ai/provider-kernel';

const LIVE_BASE = 'https://api.asaas.com/v3';
const SANDBOX_BASE = 'https://api-sandbox.asaas.com/v3';
const TIERS: PaymentsTier[] = ['STARTER', 'PRO', 'TEAM', 'AGENCY'];
const PERIODS: PaymentsPeriod[] = ['MONTHLY', 'YEARLY'];
/** Organicat commercial contract: 14-day trial, no card up front. */
export const ASAAS_TRIAL_DAYS = 14;

interface AsaasCustomer {
  id: string;
  name?: string;
  email?: string;
  externalReference?: string;
  deleted?: boolean;
}

interface AsaasSubscription {
  id: string;
  customer: string;
  billingType?: string;
  cycle?: string;
  value?: number;
  nextDueDate?: string;
  description?: string;
  status?: string;
  externalReference?: string;
  deleted?: boolean;
  dateCreated?: string;
}

interface AsaasPayment {
  id: string;
  customer?: string;
  subscription?: string;
  value?: number;
  netValue?: number;
  status?: string;
  billingType?: string;
  dueDate?: string;
  paymentDate?: string;
  dateCreated?: string;
  invoiceUrl?: string;
  /** Asaas reports the refunded amount on partially refunded payments. */
  refundedValue?: number;
  description?: string;
  externalReference?: string;
  deleted?: boolean;
}

interface AsaasList<T> {
  data?: T[];
  totalCount?: number;
  hasMore?: boolean;
}

/** Parsed `externalReference` marker this adapter stamps on subscriptions. */
interface AsaasMarker {
  orgId: string;
  identifier: string;
  tier: PaymentsTier;
  period: PaymentsPeriod;
  trialEndsAt?: Date;
  /** Deferred change (downgrade / trial upgrade) applied at next payment. */
  pendingTier?: PaymentsTier;
  pendingPeriod?: PaymentsPeriod;
  /** Set on a standalone prorated upgrade charge: the base subscription id. */
  prorateSubscriptionId?: string;
  /** Full target-plan price in centavos, stamped on a prorated charge. */
  amountCents?: number;
}

class AsaasApiError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
    this.name = 'AsaasApiError';
  }
}

function markerReference(marker: AsaasMarker): string {
  let ref = `organicat|org:${marker.orgId}|id:${marker.identifier}|tier:${marker.tier}|period:${marker.period}`;
  if (marker.trialEndsAt) ref += `|trial:${marker.trialEndsAt.toISOString()}`;
  if (marker.pendingTier) ref += `|pending:${marker.pendingTier}:${marker.pendingPeriod || marker.period}`;
  if (marker.prorateSubscriptionId) ref += `|prorate:${marker.prorateSubscriptionId}`;
  if (marker.amountCents !== undefined) ref += `|amount:${marker.amountCents}`;
  return ref;
}

function parseMarker(reference?: string | null): AsaasMarker | null {
  if (!reference || !reference.startsWith('organicat|')) {
    return null;
  }
  const parts = new Map<string, string>();
  for (const segment of reference.split('|').slice(1)) {
    const idx = segment.indexOf(':');
    if (idx > 0) {
      parts.set(segment.slice(0, idx), segment.slice(idx + 1));
    }
  }
  const orgId = parts.get('org');
  const identifier = parts.get('id');
  const tier = parts.get('tier') as PaymentsTier | undefined;
  const period = parts.get('period') as PaymentsPeriod | undefined;
  if (!orgId || !identifier || !tier || !TIERS.includes(tier) || !period || !PERIODS.includes(period)) {
    return null;
  }
  const trialRaw = parts.get('trial');
  const trialEndsAt = trialRaw ? new Date(trialRaw) : undefined;
  const [pendingTierRaw, pendingPeriodRaw] = (parts.get('pending') || '').split(':');
  const pendingTier = TIERS.includes(pendingTierRaw as PaymentsTier)
    ? (pendingTierRaw as PaymentsTier)
    : undefined;
  const pendingPeriod = PERIODS.includes(pendingPeriodRaw as PaymentsPeriod)
    ? (pendingPeriodRaw as PaymentsPeriod)
    : undefined;
  const amountRaw = Number(parts.get('amount'));
  return {
    orgId,
    identifier,
    tier,
    period,
    ...(trialEndsAt && Number.isFinite(trialEndsAt.getTime()) ? { trialEndsAt } : {}),
    ...(pendingTier ? { pendingTier, pendingPeriod: pendingPeriod || period } : {}),
    ...(parts.get('prorate') ? { prorateSubscriptionId: parts.get('prorate') } : {}),
    ...(Number.isFinite(amountRaw) && amountRaw > 0 ? { amountCents: amountRaw } : {}),
  };
}

/** Asaas dates are `YYYY-MM-DD` (America/Sao_Paulo business dates); anchor at UTC noon so the calendar day never shifts. */
function parseAsaasDate(value?: string | null): Date | null {
  if (!value) {
    return null;
  }
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const date = dateOnly
    ? new Date(Date.UTC(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]), 12))
    : new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

const TIER_LABELS: Record<PaymentsTier, string> = {
  STARTER: 'Essencial', PRO: 'Profissional', TEAM: 'Agência', AGENCY: 'Agência+',
};
function subscriptionDescription(tier: PaymentsTier, period: PaymentsPeriod): string {
  return `Organicat ${TIER_LABELS[tier]} (${period === 'YEARLY' ? 'anual' : 'mensal'})`;
}

/**
 * Audit billing L1: Asaas due dates are America/Sao_Paulo business dates.
 * Formatting in UTC made a 22h BRT checkout due "tomorrow" locally (and a
 * 14-day trial 14d+hours). Anchor the calendar day in São Paulo.
 */
function formatAsaasDate(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function toCents(value?: number): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? Math.round(value * 100) : undefined;
}

/**
 * Asaas payments adapter — hosted checkout for Brazil (Pix, boleto, card)
 * over plain REST. The buyer pays on the Asaas invoice page (`invoiceUrl`);
 * the subscription is created with `billingType: UNDEFINED` so the payer
 * picks the method there.
 *
 * Contract notes (verified against docs.asaas.com, 2026-12-26):
 * - Auth is the `access_token` header plus a mandatory `User-Agent`.
 * - A customer requires `name` + `cpfCnpj`, collected at checkout and passed
 *   through the kernel input (validated by the orchestrator, never persisted
 *   by Organicat). Lookup by `externalReference = orgId` first; creation only
 *   with a tax id — this adapter never invents one.
 * - Webhooks authenticate with our own token echoed in the
 *   `asaas-access-token` header (no HMAC). The envelope `id` (`evt_…`) is
 *   stable across redeliveries and is the ledger dedupe key; only HTTP 200
 *   counts as delivered, so a thrown error stays retryable.
 * - Access is granted on `PAYMENT_CONFIRMED` (card) or `PAYMENT_RECEIVED`
 *   (Pix/boleto); `PAYMENT_OVERDUE` starts dunning grace in the orchestrator.
 * - Trial: `allowTrial` pushes `nextDueDate` 14 days out and stamps the trial
 *   end in the marker; `PAYMENT_CREATED` for that first charge activates a
 *   `trialing` state. No card is collected up front.
 * - No period-end cancel at the vendor: `setCancelAtPeriodEnd(true)` deletes
 *   the subscription now and returns the next due date as `cancelAt`; the
 *   orchestrator keeps access until then (`periodEndCancel: false`). The
 *   resulting SUBSCRIPTION_DELETED webhook carries `preservePaidTime` so it
 *   cannot tear access down early. Undo (`false`) recreates the vendor
 *   subscription with `nextDueDate` at the scheduled end, from the local
 *   facts the orchestrator passes (`PaymentsResumeContext`).
 * - Plan change / proration (F1-08) are implemented behind the kernel
 *   contract but the capability flags stay OFF until sandbox homologation
 *   (F1-06): the UI hides the flow, nothing is sold on untested vendor
 *   behavior. Policy defaults live in `./proration.ts` (D08 open).
 *   Upgrade = standalone prorated charge due today; the tier only moves
 *   when that charge is confirmed (webhook PUTs value + marker), so an
 *   abandoned invoice changes nothing. Downgrade = PUT the lower value now
 *   with a pending marker; entitlements move at the renewal payment via
 *   the orchestrator + `commitPendingTier`. Portal/add-ons/promo: not wired.
 */
export class AsaasPaymentsAdapter implements PaymentsCapability {
  readonly name = 'asaas';
  readonly capabilities: PaymentsCapabilityFlags = {
    checkoutMode: 'hosted',
    portal: false,
    proration: false,
    addons: false,
    refunds: true,
    promoCodes: false,
    trials: true,
    cardCheck: false,
    chargesHistory: true,
    periodEndCancel: false,
    planChange: false,
    // Undo recreates the deleted vendor subscription for the period end.
    resumeAfterCancel: true,
  };
  readonly requiredEnvKeys = ['ASAAS_API_KEY', 'ASAAS_WEBHOOK_TOKEN'];

  constructor(private readonly _fetch: SafeFetchPort) {}

  private get base(): string {
    // Unset = production (documented default). A set-but-unknown value (typo
    // like `sandbx`) fails closed instead of silently charging on the live
    // API during what the operator believed was a sandbox test (audit H6).
    const env = (process.env.ASAAS_ENV || 'production').trim().toLowerCase();
    if (env === 'sandbox') {
      return SANDBOX_BASE;
    }
    if (env === 'production') {
      return LIVE_BASE;
    }
    throw new Error(
      'ASAAS_ENV inválido: use "production" ou "sandbox". Pagamentos Asaas desativados até corrigir.',
    );
  }

  isConfigured(): boolean {
    // Complete config or nothing (audit H6): with only the API key checkout
    // would sell while every webhook 401s on the missing token — the payer
    // pays and never gets access. An invalid ASAAS_ENV also unconfigures.
    const env = (process.env.ASAAS_ENV || 'production').trim().toLowerCase();
    return (
      !!process.env.ASAAS_API_KEY &&
      !!process.env.ASAAS_WEBHOOK_TOKEN &&
      (env === 'production' || env === 'sandbox')
    );
  }

  publicConfig(): PaymentsPublicConfig {
    return {
      providerId: this.name,
      checkoutMode: this.capabilities.checkoutMode,
      capabilities: this.capabilities,
    };
  }

  // ---------------------------------------------------------------- REST plumbing

  private async _api<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await this._fetch(`${this.base}${path}`, {
      method,
      headers: {
        access_token: process.env.ASAAS_API_KEY || '',
        'User-Agent': process.env.ASAAS_USER_AGENT || 'Organicat/1.0',
        'Content-Type': 'application/json',
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    if (!res.ok) {
      // Audit billing M14: never echo the vendor response body — Asaas error
      // payloads can carry customer data (cpfCnpj, email) and this message
      // reaches logs, Sentry and the webhook 500 response. Drain the body
      // so the connection can be reused; keep only method/path/status.
      await res.text().catch(() => '');
      throw new AsaasApiError(
        `Falha na comunicação com o Asaas (${method} ${path.split('?')[0]}): HTTP ${res.status}. Tente novamente em alguns minutos.`,
        res.status,
      );
    }
    if (res.status === 204) {
      return undefined as T;
    }
    return (await res.json()) as T;
  }

  private async _list<T>(path: string, maxItems = 10100): Promise<T[]> {
    const items: T[] = [];
    const limit = 100;
    for (let offset = 0; offset < maxItems; offset += limit) {
      const sep = path.includes('?') ? '&' : '?';
      const page = await this._api<AsaasList<T>>('GET', `${path}${sep}limit=${limit}&offset=${offset}`);
      items.push(...(page.data || []));
      if (!page.hasMore) {
        break;
      }
    }
    return items;
  }

  // ---------------------------------------------------------------- customers

  async ensureCustomer(input: {
    orgId: string;
    orgName: string;
    email: string;
    existingRef: string | null;
    payerName?: string;
    taxId?: string;
  }): Promise<string | null> {
    if (input.existingRef) {
      // Audit billing M8: a stored ref whose customer was deleted at the
      // vendor used to fail every checkout forever. Validate it; a deleted
      // or missing customer falls through to lookup/recreate below.
      try {
        const existing = await this._api<AsaasCustomer>(
          'GET',
          `/customers/${encodeURIComponent(input.existingRef)}`,
        );
        if (!existing.deleted) {
          return input.existingRef;
        }
      } catch (err) {
        if ((err as AsaasApiError)?.status !== 404) {
          throw err;
        }
      }
    }
    const found = await this._list<AsaasCustomer>(
      `/customers?externalReference=${encodeURIComponent(input.orgId)}`,
    );
    // Deterministic pick when a past race created duplicates: every caller
    // converges on the same customer instead of an arbitrary list order.
    // (The orchestrator also serializes checkout per org, so new duplicates
    // should not be minted; existing ones are an operator cleanup.)
    const customer = found
      .filter((c) => !c.deleted)
      .sort((a, b) => a.id.localeCompare(b.id))[0];
    if (customer) {
      return customer.id;
    }
    const cpfCnpj = (input.taxId || '').replace(/\D/g, '');
    if (!cpfCnpj) {
      // Asaas requires cpfCnpj to create a customer. Refuse rather than
      // fabricate one; checkout must collect CPF/CNPJ first.
      throw new Error(
        'Informe o CPF/CNPJ do pagador para assinar via Asaas.',
      );
    }
    const created = await this._api<AsaasCustomer>('POST', '/customers', {
      name: input.payerName?.trim() || input.orgName,
      cpfCnpj,
      email: input.email || undefined,
      externalReference: input.orgId,
    });
    return created.id;
  }

  // ---------------------------------------------------------------- checkout

  async createCheckout(request: PaymentsCheckoutRequest): Promise<PaymentsCheckoutResult> {
    if (!request.customerRef) {
      throw new Error('Não foi possível iniciar o checkout Asaas: cliente de pagamento não identificado. Tente novamente.');
    }
    // Idempotency (audit H1): a repeated/abandoned checkout must not mint a
    // second live subscription charging every month. Reuse the pending
    // invoice of a live subscription for the same tier/period, cancel
    // never-paid leftovers of a different plan (changed mind before paying),
    // and refuse when a different plan is already paid (that is a plan
    // change, not a new checkout). Any vendor read failure throws — failing
    // closed beats creating a duplicate. The orchestrator also serializes
    // checkout per org, so the list-then-create window is not racy in-app.
    const now = new Date();
    const live = (await this._customerSubscriptions(request.customerRef)).filter(
      (s) =>
        !s.deleted &&
        s.status === 'ACTIVE' &&
        parseMarker(s.externalReference)?.orgId === request.orgId,
    );
    let preservedTrialEndsAt: Date | undefined;
    if (live.length) {
      const infos = [];
      for (const subscription of live) {
        const marker = parseMarker(subscription.externalReference)!;
        const payments = await this._list<AsaasPayment>(
          `/subscriptions/${encodeURIComponent(subscription.id)}/payments`,
        );
        const paid = payments.some(
          (p) => !p.deleted && (p.status === 'RECEIVED' || p.status === 'CONFIRMED'),
        );
        const pendingInvoice = payments
          .filter(
            (p) =>
              !p.deleted &&
              (p.status === 'PENDING' || p.status === 'OVERDUE') &&
              p.invoiceUrl,
          )
          .sort((a, b) => String(a.dueDate || '').localeCompare(String(b.dueDate || '')))[0];
        infos.push({ subscription, marker, paid, pendingInvoice });
      }
      const samePlan = infos.filter(
        (i) => i.marker.tier === request.plan.tier && i.marker.period === request.period,
      );
      const paidDifferent = infos.find((i) => i.paid && !samePlan.includes(i));
      if (paidDifferent) {
        throw new Error(
          'Já existe uma assinatura Asaas ativa e paga para esta organização. Cancele a atual ou aguarde o fim do período antes de assinar outro plano.',
        );
      }
      const cancelUnpaidExcept = async (keepId?: string) => {
        for (const info of infos) {
          if (info.paid || info.subscription.id === keepId) continue;
          if (
            info.marker.trialEndsAt &&
            info.marker.trialEndsAt.getTime() > now.getTime() &&
            (!preservedTrialEndsAt || info.marker.trialEndsAt < preservedTrialEndsAt)
          ) {
            // Switching plan mid-trial keeps the original trial end —
            // recreating must not restart the 14 free days.
            preservedTrialEndsAt = info.marker.trialEndsAt;
          }
          await this._api(
            'DELETE',
            `/subscriptions/${encodeURIComponent(info.subscription.id)}`,
          );
        }
      };
      const reusable = samePlan.find((i) => i.pendingInvoice);
      if (reusable) {
        await cancelUnpaidExcept(reusable.subscription.id);
        return { kind: 'redirect', url: reusable.pendingInvoice!.invoiceUrl! };
      }
      if (samePlan.some((i) => i.paid)) {
        // Already subscribed and paid up on this exact plan: nothing to sell.
        await cancelUnpaidExcept();
        return { kind: 'applied' };
      }
      await cancelUnpaidExcept();
    }
    // A preserved trial end is an already-granted trial: honour it even if
    // this retry no longer passes allowTrial.
    const trialEndsAt =
      preservedTrialEndsAt ||
      (request.allowTrial
        ? new Date(now.getTime() + ASAAS_TRIAL_DAYS * 24 * 60 * 60 * 1000)
        : undefined);
    const marker: AsaasMarker = {
      orgId: request.orgId,
      identifier: request.identifier,
      tier: request.plan.tier,
      period: request.period,
      ...(trialEndsAt ? { trialEndsAt } : {}),
    };
    const subscription = await this._api<AsaasSubscription>('POST', '/subscriptions', {
      customer: request.customerRef,
      billingType: 'UNDEFINED',
      value: planUnitAmountCents(request.plan, request.period) / 100,
      nextDueDate: formatAsaasDate(trialEndsAt || now),
      cycle: request.period === 'YEARLY' ? 'YEARLY' : 'MONTHLY',
      description: subscriptionDescription(request.plan.tier, request.period),
      externalReference: markerReference(marker),
    });
    const payments = await this._list<AsaasPayment>(
      `/subscriptions/${encodeURIComponent(subscription.id)}/payments`,
    );
    const first = payments.find((p) => !p.deleted && p.invoiceUrl) || payments[0];
    if (!first?.invoiceUrl) {
      throw new Error(
        'A assinatura foi criada no Asaas, mas sem link de pagamento. Tente novamente em alguns minutos.',
      );
    }
    return { kind: 'redirect', url: first.invoiceUrl };
  }

  async checkoutStatus(input: {
    customerRef: string | null;
    identifier: string;
    providerRef?: string;
  }): Promise<'pending' | 'canceled' | 'unknown'> {
    const subscription = await this._findSubscription(input.customerRef, input.providerRef, input.identifier);
    if (!subscription) {
      return 'unknown';
    }
    return subscription.deleted || subscription.status === 'INACTIVE' ? 'canceled' : 'pending';
  }

  async pullSubscription(providerRef: string): Promise<NormalizedPaymentEvent[]> {
    const state = await this.fetchSubscriptionState({ customerRef: '', providerSubscriptionRef: providerRef });
    if (!state || (state.status !== 'active' && state.status !== 'trialing')) {
      return [];
    }
    const subscription = await this._getSubscription(providerRef).catch(() => null);
    const marker = parseMarker(subscription?.externalReference);
    return [
      {
        type: 'subscription.updated',
        customerRef: subscription?.customer || '',
        ...(marker ? { orgIdHint: marker.orgId } : {}),
        state,
      },
    ];
  }

  // ---------------------------------------------------------------- subscription state

  private async _getSubscription(id: string): Promise<AsaasSubscription> {
    return this._api<AsaasSubscription>('GET', `/subscriptions/${encodeURIComponent(id)}`);
  }

  private async _customerSubscriptions(customerRef: string): Promise<AsaasSubscription[]> {
    if (!customerRef) {
      return [];
    }
    const all = await this._list<AsaasSubscription>(
      `/subscriptions?customer=${encodeURIComponent(customerRef)}`,
    );
    return all.filter((s) => parseMarker(s.externalReference));
  }

  private async _findSubscription(
    customerRef: string | null,
    providerSubscriptionRef?: string,
    identifier?: string,
  ): Promise<AsaasSubscription | null> {
    if (providerSubscriptionRef) {
      try {
        return await this._getSubscription(providerSubscriptionRef);
      } catch (err) {
        if ((err as AsaasApiError)?.status === 404) {
          return null;
        }
        throw err;
      }
    }
    if (!customerRef) {
      return null;
    }
    const subscriptions = await this._customerSubscriptions(customerRef);
    const live = subscriptions.filter((s) => !s.deleted && s.status === 'ACTIVE');
    if (identifier) {
      return (
        live.find((s) => parseMarker(s.externalReference)?.identifier === identifier) ||
        subscriptions.find((s) => parseMarker(s.externalReference)?.identifier === identifier) ||
        null
      );
    }
    // Audit billing L3: with duplicate live subscriptions and no identifier
    // the vendor list order is not guaranteed, so live[0] could make
    // cancel/change act on the wrong subscription. Prefer a subscription
    // with a confirmed payment (the one actually funding access); break
    // remaining ties deterministically by creation date, then id.
    const byAge = (a: AsaasSubscription, b: AsaasSubscription) =>
      String(a.dateCreated || '').localeCompare(String(b.dateCreated || '')) ||
      a.id.localeCompare(b.id);
    if (live.length > 1) {
      const paid: AsaasSubscription[] = [];
      for (const candidate of [...live].sort(byAge)) {
        const payments = await this._subscriptionPayments(candidate.id).catch(
          () => [] as AsaasPayment[],
        );
        if (payments.some((pay) => !pay.deleted && (pay.status === 'RECEIVED' || pay.status === 'CONFIRMED'))) {
          paid.push(candidate);
        }
      }
      if (paid.length) return paid[0];
      return [...live].sort(byAge)[0];
    }
    return live[0] || [...subscriptions].sort(byAge)[0] || null;
  }

  private _toState(
    subscription: AsaasSubscription,
    marker: AsaasMarker,
    paymentOrPayments?: AsaasPayment | AsaasPayment[] | null,
  ): NormalizedSubscriptionState {
    const nextDueDate = parseAsaasDate(subscription.nextDueDate);
    const now = Date.now();
    const payments = (Array.isArray(paymentOrPayments)
      ? paymentOrPayments
      : paymentOrPayments
        ? [paymentOrPayments]
        : []
    ).filter((payment) => !payment.deleted);
    const latestPayment = [...payments].sort((a, b) =>
      String(b.dueDate || '').localeCompare(String(a.dueDate || '')),
    )[0];
    // Any unresolved overdue charge means past_due (audit M5, load-bearing
    // for the H8 grace-expiry sweep): looking only at the payment with the
    // latest dueDate let an old OVERDUE hide behind a newer PENDING charge
    // and report `active` for a customer who never paid — including a
    // trial that ended unpaid when the OVERDUE webhook was lost. A PENDING
    // charge whose due date already passed counts too (Asaas may not have
    // flipped it to OVERDUE yet).
    const today = formatAsaasDate(new Date(now));
    const hasOverdue = payments.some(
      (payment) =>
        payment.status === 'OVERDUE' ||
        (payment.status === 'PENDING' &&
          !!payment.dueDate &&
          String(payment.dueDate).slice(0, 10) < today),
    );
    const hasConfirmedPayment = payments.some(
      (payment) => payment.status === 'RECEIVED' || payment.status === 'CONFIRMED',
    );
    // Audit billing M5: a trial that ended with no confirmed payment is
    // past_due even when the OVERDUE webhook was lost and the only charge
    // on file is a future-dated PENDING — reporting `active` kept access
    // forever without paying.
    const trialExpiredUnpaid =
      !!marker.trialEndsAt && marker.trialEndsAt.getTime() <= now && !hasConfirmedPayment;
    let status: PaymentsSubscriptionStatus;
    if (subscription.deleted || subscription.status === 'INACTIVE' || subscription.status === 'EXPIRED') {
      status = 'canceled';
    } else if (hasOverdue || trialExpiredUnpaid) {
      status = 'past_due';
    } else if (
      marker.trialEndsAt &&
      marker.trialEndsAt.getTime() > now &&
      latestPayment?.status !== 'RECEIVED' &&
      latestPayment?.status !== 'CONFIRMED'
    ) {
      status = 'trialing';
    } else {
      status = 'active';
    }
    const amountCents = toCents(subscription.value);
    return {
      tier: marker.tier,
      period: marker.period,
      status,
      identifier: marker.identifier,
      providerSubscriptionRef: subscription.id,
      isTrialing: status === 'trialing',
      cancelAt: status === 'canceled' ? nextDueDate : null,
      pendingTier: marker.pendingTier && marker.pendingTier !== marker.tier ? marker.pendingTier : null,
      pendingPeriod:
        marker.pendingTier && marker.pendingTier !== marker.tier
          ? marker.pendingPeriod || marker.period
          : marker.pendingPeriod && marker.pendingPeriod !== marker.period
            ? marker.pendingPeriod
            : null,
      expiresAt: null,
      trialEndsAt: marker.trialEndsAt || null,
      currentPeriodEnd: nextDueDate,
      ...(amountCents !== undefined ? { upcomingAmountCents: amountCents } : {}),
      upcomingCurrency: 'brl',
    };
  }

  async fetchSubscriptionState(input: {
    customerRef: string;
    providerSubscriptionRef?: string;
  }): Promise<NormalizedSubscriptionState | null> {
    const subscription = await this._findSubscription(
      input.customerRef || null,
      input.providerSubscriptionRef,
    );
    if (!subscription) {
      return null;
    }
    const marker = parseMarker(subscription.externalReference);
    if (!marker) {
      return null;
    }
    // No catch: a payments-list outage must reject (kernel contract for
    // fetchSubscriptionState), never degrade to an empty list that reads
    // as `active`. Callers retry — the grace sweep must not clear a grace
    // marker, nor skip a terminal cancel, on a blind lookup.
    const payments = await this._list<AsaasPayment>(
      `/subscriptions/${encodeURIComponent(subscription.id)}/payments`,
    );
    return this._toState(subscription, marker, payments);
  }

  // ---------------------------------------------------------------- cancel / trial

  async setCancelAtPeriodEnd(
    customerRef: string,
    cancel: boolean | 'toggle',
    resumeContext?: PaymentsResumeContext,
  ): Promise<{
    cancelAt: Date | null;
    cancelAtPeriodEnd: boolean;
    canceledNow: boolean;
    providerSubscriptionRef?: string;
  }> {
    if (cancel === false) {
      return this._resumeSubscription(customerRef, resumeContext);
    }
    const subscription = await this._findSubscription(customerRef);
    if (!subscription || subscription.deleted || subscription.status !== 'ACTIVE') {
      // Idempotent re-cancel (audit H4): our first cancel already deleted
      // the vendor subscription while paid access runs to its next due
      // date. A second cancel (double click, retry, other tab) must return
      // that same period end — reporting canceledNow here made the
      // orchestrator drop the local row and the paid days with it.
      if (subscription?.deleted) {
        const marker = parseMarker(subscription.externalReference);
        const cancelAt =
          marker?.trialEndsAt && marker.trialEndsAt.getTime() > Date.now()
            ? marker.trialEndsAt
            : parseAsaasDate(subscription.nextDueDate);
        if (cancelAt && cancelAt.getTime() > Date.now()) {
          return { cancelAt, cancelAtPeriodEnd: true, canceledNow: false };
        }
      }
      return { cancelAt: null, cancelAtPeriodEnd: false, canceledNow: true };
    }
    const marker = parseMarker(subscription.externalReference);
    const cancelAt =
      marker?.trialEndsAt && marker.trialEndsAt.getTime() > Date.now()
        ? marker.trialEndsAt
        : parseAsaasDate(subscription.nextDueDate);
    await this._api('DELETE', `/subscriptions/${encodeURIComponent(subscription.id)}`);
    // Cancelling with the period already over (overdue/grace): there is no
    // paid time left to preserve, so the orchestrator drops the row now
    // instead of keeping a past cancelAt alive on slack.
    if (!cancelAt || cancelAt.getTime() <= Date.now()) {
      return { cancelAt: cancelAt ?? null, cancelAtPeriodEnd: false, canceledNow: true };
    }
    return { cancelAt, cancelAtPeriodEnd: true, canceledNow: false };
  }

  /**
   * Undo a scheduled cancellation: the vendor subscription was deleted at
   * cancel time, so recreate it charging next at the scheduled end. The
   * recreated marker keeps the local identifier, so webhook state binds to
   * the same local row. Idempotent: a live vendor subscription (undo raced
   * the delete, or a repeated undo) is already the resumed state.
   */
  private async _resumeSubscription(
    customerRef: string,
    resumeContext?: PaymentsResumeContext,
  ): Promise<{
    cancelAt: Date | null;
    cancelAtPeriodEnd: boolean;
    canceledNow: boolean;
    providerSubscriptionRef?: string;
  }> {
    const existing = await this._findSubscription(customerRef);
    if (existing && !existing.deleted && existing.status === 'ACTIVE') {
      return {
        cancelAt: null,
        cancelAtPeriodEnd: false,
        canceledNow: false,
        providerSubscriptionRef: existing.id,
      };
    }
    if (!resumeContext || resumeContext.nextDueDate.getTime() <= Date.now()) {
      throw new PaymentsUnsupportedOperationError(
        this.name,
        'resumeSubscription',
        'O período já terminou; assine novamente para reativar.',
      );
    }
    // Audit billing M4: carry the scheduled downgrade and the running
    // trial into the recreated marker — dropping them renewed at the full
    // current-tier price and flipped a trial to `active` before payment.
    // amountCents from the orchestrator is already the pending plan's
    // price when a downgrade is scheduled (the renewal charge amount).
    const marker: AsaasMarker = {
      orgId: resumeContext.orgId,
      identifier: resumeContext.identifier || `resume-${Date.now()}`,
      tier: resumeContext.tier,
      period: resumeContext.period,
      ...(resumeContext.trialEndsAt && resumeContext.trialEndsAt.getTime() > Date.now()
        ? { trialEndsAt: resumeContext.trialEndsAt }
        : {}),
      ...(resumeContext.pendingTier
        ? {
            pendingTier: resumeContext.pendingTier,
            pendingPeriod: resumeContext.pendingPeriod || resumeContext.period,
          }
        : {}),
    };
    const recreated = await this._api<AsaasSubscription>('POST', '/subscriptions', {
      customer: customerRef,
      billingType: 'UNDEFINED',
      value: resumeContext.amountCents / 100,
      nextDueDate: formatAsaasDate(resumeContext.nextDueDate),
      cycle: resumeContext.period === 'YEARLY' ? 'YEARLY' : 'MONTHLY',
      description: subscriptionDescription(resumeContext.tier, resumeContext.period),
      externalReference: markerReference(marker),
    });
    return {
      cancelAt: null,
      cancelAtPeriodEnd: false,
      canceledNow: false,
      providerSubscriptionRef: recreated.id,
    };
  }

  async cancelNow(customerRef: string): Promise<PaymentsCancelResult> {
    const subscriptions = await this._customerSubscriptions(customerRef);
    const live = subscriptions.filter((s) => !s.deleted && s.status === 'ACTIVE');
    for (const subscription of live) {
      await this._api('DELETE', `/subscriptions/${encodeURIComponent(subscription.id)}`);
    }
    return { canceled: live.length > 0 };
  }

  async cancelSubscription(
    customerRef: string,
    providerSubscriptionRef: string,
  ): Promise<PaymentsCancelResult> {
    let subscription: AsaasSubscription;
    try {
      subscription = await this._getSubscription(providerSubscriptionRef);
    } catch (err) {
      if ((err as AsaasApiError)?.status === 404) {
        return { canceled: false };
      }
      throw err;
    }
    if (subscription.deleted || subscription.status !== 'ACTIVE') {
      return { canceled: false };
    }
    if (customerRef && subscription.customer !== customerRef) {
      return { canceled: false };
    }
    await this._api('DELETE', `/subscriptions/${encodeURIComponent(subscription.id)}`);
    return { canceled: true };
  }

  async finishTrial(customerRef: string): Promise<void> {
    const subscription = await this._findSubscription(customerRef);
    if (!subscription || subscription.deleted) {
      return;
    }
    const marker = parseMarker(subscription.externalReference);
    if (!marker?.trialEndsAt || marker.trialEndsAt.getTime() <= Date.now()) {
      return;
    }
    const payments = await this._list<AsaasPayment>(
      `/subscriptions/${encodeURIComponent(subscription.id)}/payments`,
    );
    // Audit billing L2: list order is not guaranteed — the trial's first
    // charge is the earliest-due PENDING, not payments[0] (which could be a
    // future renewal pulled due today by mistake).
    const pending = payments
      .filter((p) => !p.deleted && p.status === 'PENDING')
      .sort((a, b) =>
        String(a.dueDate || '').localeCompare(String(b.dueDate || '')) ||
        String(a.dateCreated || '').localeCompare(String(b.dateCreated || '')) ||
        a.id.localeCompare(b.id),
      )[0];
    if (!pending) {
      return;
    }
    // Bring the first charge due today so the payer can settle it now.
    // Sandbox-verify: Asaas accepts dueDate updates on pending payments.
    await this._api('PUT', `/payments/${encodeURIComponent(pending.id)}`, {
      dueDate: formatAsaasDate(new Date()),
    });
    // Clear the trial marker too (audit L2): leaving trialEndsAt stamped
    // kept the normalized state `trialing` until the charge settled, even
    // though the trial was explicitly finished.
    const { trialEndsAt: _finishedTrial, ...rest } = marker;
    await this._api('PUT', `/subscriptions/${encodeURIComponent(subscription.id)}`, {
      nextDueDate: formatAsaasDate(new Date()),
      externalReference: markerReference(rest),
    });
  }

  // ---------------------------------------------------------------- plan change (F1-08)

  private async _subscriptionPayments(subscriptionId: string): Promise<AsaasPayment[]> {
    return this._list<AsaasPayment>(
      `/subscriptions/${encodeURIComponent(subscriptionId)}/payments`,
    ).catch(() => [] as AsaasPayment[]);
  }

  /** Current paid window: last settled charge's due date -> next due date. */
  private _periodWindow(
    subscription: AsaasSubscription,
    marker: AsaasMarker,
    payments: AsaasPayment[],
  ): { start: Date; end: Date } {
    const end = parseAsaasDate(subscription.nextDueDate) || new Date();
    const settled = payments
      .filter((pay) => !pay.deleted && (pay.status === 'RECEIVED' || pay.status === 'CONFIRMED'))
      .map((pay) => parseAsaasDate(pay.dueDate))
      .filter((d): d is Date => !!d && d.getTime() < end.getTime())
      .sort((a, b) => b.getTime() - a.getTime())[0];
    if (settled) return { start: settled, end };
    const start = new Date(end);
    if (marker.period === 'YEARLY') start.setUTCFullYear(start.getUTCFullYear() - 1);
    else start.setUTCMonth(start.getUTCMonth() - 1);
    return { start, end };
  }

  private _isTrialing(marker: AsaasMarker, payments: AsaasPayment[]): boolean {
    return !!(
      marker.trialEndsAt &&
      marker.trialEndsAt.getTime() > Date.now() &&
      !payments.some((pay) => pay.status === 'RECEIVED' || pay.status === 'CONFIRMED')
    );
  }

  /** Keep an already-generated pending renewal charge in step with a PUT. Sandbox-verify. */
  private async _syncPendingCharge(
    subscription: AsaasSubscription,
    payments: AsaasPayment[],
    amountCents: number,
  ): Promise<void> {
    const pending = payments.find(
      (pay) => !pay.deleted && pay.status === 'PENDING' && pay.dueDate === subscription.nextDueDate,
    );
    if (pending && toCents(pending.value) !== amountCents) {
      await this._api('PUT', `/payments/${encodeURIComponent(pending.id)}`, {
        value: amountCents / 100,
      }).catch(() => undefined);
    }
  }

  async previewProration(input: {
    customerRef: string;
    plan: PaymentsPlanChangeRequest['plan'];
    period: PaymentsPeriod;
  }): Promise<{ amountCents: number }> {
    const subscription = await this._findSubscription(input.customerRef);
    const marker = subscription && parseMarker(subscription.externalReference);
    if (!subscription || !marker || subscription.deleted || subscription.status !== 'ACTIVE') {
      return { amountCents: 0 };
    }
    const payments = await this._subscriptionPayments(subscription.id);
    if (this._isTrialing(marker, payments)) {
      return { amountCents: 0 };
    }
    const window = this._periodWindow(subscription, marker, payments);
    const quote = quoteProration({
      currentAmountCents: toCents(subscription.value) || 0,
      newAmountCents: planUnitAmountCents(input.plan, input.period),
      periodStart: window.start,
      periodEnd: window.end,
      now: new Date(),
      samePeriod: input.period === marker.period,
    });
    return { amountCents: quote.amountDueCents };
  }

  async changePlan(request: PaymentsPlanChangeRequest): Promise<PaymentsPlanChangeResult> {
    const subscription = await this._findSubscription(request.customerRef);
    const marker = subscription && parseMarker(subscription.externalReference);
    if (!subscription || !marker || subscription.deleted || subscription.status !== 'ACTIVE') {
      // Includes cancel-pending: cancel deletes the vendor subscription, so
      // there is nothing to change until the customer subscribes again.
      throw new Error('Não há assinatura Asaas ativa para trocar de plano nesta organização. Assine novamente para continuar.');
    }
    const payments = await this._subscriptionPayments(subscription.id);
    if (payments.some((pay) => !pay.deleted && pay.status === 'OVERDUE')) {
      // Grace/past-due: settle the overdue charge first; a plan change must
      // not paper over dunning or mint a second competing invoice.
      throw new Error(
        'Há uma cobrança vencida nesta assinatura. Regularize o pagamento antes de trocar de plano.',
      );
    }
    const targetCents = planUnitAmountCents(request.plan, request.period);

    if (request.direction === 'downgrade' || request.direction === 'undo') {
      // Audit billing M3: a deferred change keeps the CURRENT cycle. A
      // period switch here PUT the new period's price into the old cycle
      // (monthly->yearly charged 10x at the next monthly due date) and
      // _syncPendingCharge pushed that wrong amount onto the pending
      // renewal charge. Switch period after the downgrade lands.
      if (request.period !== marker.period) {
        throw new Error(
          'A troca para um plano menor mantém o período de cobrança atual. Troque o período depois que o novo plano entrar em vigor.',
        );
      }
      // Downgrade defers to renewal (pending marker, lower value from the
      // next charge); undo restores the current tier's value and clears it.
      const pending =
        request.direction === 'downgrade'
          ? { pendingTier: request.plan.tier, pendingPeriod: request.period }
          : {};
      await this._api('PUT', `/subscriptions/${encodeURIComponent(subscription.id)}`, {
        value: targetCents / 100,
        externalReference: markerReference({ ...marker, ...pending, pendingTier: pending.pendingTier, pendingPeriod: pending.pendingPeriod }),
      });
      await this._syncPendingCharge(subscription, payments, targetCents);
      return request.direction === 'downgrade'
        ? { kind: 'pending', tier: request.plan.tier }
        : { kind: 'applied' };
    }

    // Upgrade / period switch.
    if (this._isTrialing(marker, payments)) {
      // Nothing paid yet: new price from the first charge, tier moves when
      // that payment lands (orchestrator applies pendingTier then).
      await this._api('PUT', `/subscriptions/${encodeURIComponent(subscription.id)}`, {
        value: targetCents / 100,
        cycle: request.period === 'YEARLY' ? 'YEARLY' : 'MONTHLY',
        externalReference: markerReference({
          ...marker,
          pendingTier: request.plan.tier,
          pendingPeriod: request.period,
        }),
      });
      await this._syncPendingCharge(subscription, payments, targetCents);
      return { kind: 'pending', tier: request.plan.tier };
    }

    const window = this._periodWindow(subscription, marker, payments);
    const quote = quoteProration({
      currentAmountCents: toCents(subscription.value) || 0,
      newAmountCents: targetCents,
      periodStart: window.start,
      periodEnd: window.end,
      now: new Date(),
      samePeriod: request.period === marker.period,
    });
    if (quote.amountDueCents <= 0) {
      if (request.period !== marker.period) {
        // Audit billing M3: with nothing due today a period switch cannot
        // be deferred safely — PUTting the new period's value into the old
        // cycle charges the wrong amount at the next due date. Refuse;
        // the switch can be made at renewal (or as a paid upgrade).
        throw new Error(
          'A troca de período sem cobrança proporcional não pode ser agendada neste ciclo. Faça a troca na renovação do plano.',
        );
      }
      await this._api('PUT', `/subscriptions/${encodeURIComponent(subscription.id)}`, {
        value: targetCents / 100,
        externalReference: markerReference({
          ...marker,
          pendingTier: request.plan.tier,
          pendingPeriod: request.period,
        }),
      });
      return { kind: 'pending', tier: request.plan.tier };
    }
    // Standalone prorated charge. The subscription itself is untouched until
    // this charge is confirmed (webhook), so abandoning the invoice is a
    // no-op and the renewal keeps the old price.
    const charge = await this._api<AsaasPayment>('POST', '/payments', {
      customer: request.customerRef,
      billingType: 'UNDEFINED',
      value: quote.amountDueCents / 100,
      dueDate: formatAsaasDate(new Date()),
      description: `Organicat upgrade proporcional ${TIER_LABELS[marker.tier]} -> ${TIER_LABELS[request.plan.tier]} (${quote.remainingDays} dias)`,
      externalReference: markerReference({
        orgId: marker.orgId,
        identifier: request.identifier,
        tier: request.plan.tier,
        period: request.period,
        prorateSubscriptionId: subscription.id,
        amountCents: targetCents,
      }),
    });
    if (!charge.invoiceUrl) {
      throw new Error('A cobrança proporcional foi criada no Asaas, mas sem link de pagamento. Tente novamente em alguns minutos.');
    }
    return { kind: 'redirect', url: charge.invoiceUrl };
  }

  /** Orchestrator applied a pending tier at renewal; make the marker agree. */
  async commitPendingTier(
    customerRef: string,
    tier: PaymentsTier,
    providerSubscriptionRef?: string,
    amountCents?: number,
  ): Promise<void> {
    const subscription = await this._findSubscription(customerRef, providerSubscriptionRef);
    const marker = subscription && parseMarker(subscription.externalReference);
    if (!subscription || !marker) return;
    const period = marker.pendingPeriod || marker.period;
    await this._api('PUT', `/subscriptions/${encodeURIComponent(subscription.id)}`, {
      // Audit billing M2/M3: a prorated upgrade between scheduling and
      // commit overwrote the vendor value with the upgrade price; restore
      // the committed plan's price so the next renewal charges it.
      ...(amountCents && amountCents > 0 ? { value: amountCents / 100 } : {}),
      cycle: period === 'YEARLY' ? 'YEARLY' : 'MONTHLY',
      description: subscriptionDescription(tier, period),
      externalReference: markerReference({
        orgId: marker.orgId,
        identifier: marker.identifier,
        tier,
        period,
        ...(marker.trialEndsAt ? { trialEndsAt: marker.trialEndsAt } : {}),
      }),
    });
  }


  // ---------------------------------------------------------------- charges

  async listCharges(customerRef: string): Promise<PaymentsCharge[]> {
    const subscriptions = await this._customerSubscriptions(customerRef);
    const ours = new Set(subscriptions.map((s) => s.id));
    // Audit billing M9: cap the history pull — the charges page does not
    // need every payment since account creation (newest first at Asaas).
    const payments = await this._list<AsaasPayment>(
      `/payments?customer=${encodeURIComponent(customerRef)}`,
      200,
    );
    return payments
      .filter((p) => !p.deleted && (parseMarker(p.externalReference) || (p.subscription && ours.has(p.subscription))))
      .map((p) => {
        const amountCents = toCents(p.value) || 0;
        const refunded = p.status === 'REFUNDED' || p.status === 'PARTIALLY_REFUNDED';
        // Audit billing M13: real status and real refunded amount — a
        // partial refund used to report amountRefundedCents 0 and every
        // charge (PENDING/OVERDUE included) read as succeeded upstream.
        const status =
          p.status === 'REFUNDED'
            ? ('refunded' as const)
            : p.status === 'PARTIALLY_REFUNDED'
              ? ('partially_refunded' as const)
              : p.status === 'RECEIVED' || p.status === 'CONFIRMED'
                ? ('succeeded' as const)
                : p.status === 'OVERDUE'
                  ? ('failed' as const)
                  : ('pending' as const);
        return {
          id: p.id,
          status,
          amountCents,
          currency: 'brl',
          createdAt: parseAsaasDate(p.dateCreated) || parseAsaasDate(p.dueDate) || new Date(0),
          refunded,
          amountRefundedCents:
            p.status === 'REFUNDED'
              ? amountCents
              : p.status === 'PARTIALLY_REFUNDED'
                ? toCents(p.refundedValue) || 0
                : 0,
          description: p.description || null,
          receiptUrl: p.invoiceUrl || null,
          invoicePdfUrl: null,
        };
      })
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async refund(
    customerRef: string,
    chargeIds: string[],
  ): Promise<{ refunded: string[]; failed: string[] }> {
    const refunded: string[] = [];
    const failed: string[] = [];
    for (const chargeId of chargeIds) {
      try {
        const payment = await this._api<AsaasPayment>('GET', `/payments/${encodeURIComponent(chargeId)}`);
        if (customerRef && payment.customer !== customerRef) {
          failed.push(chargeId);
          continue;
        }
        // Audit billing M13: only a settled charge can be refunded — a
        // PENDING/OVERDUE/already-refunded one must fail here instead of
        // POSTing a refund the vendor rejects (or double-refunding).
        if (payment.status !== 'RECEIVED' && payment.status !== 'CONFIRMED') {
          failed.push(chargeId);
          continue;
        }
        await this._api('POST', `/payments/${encodeURIComponent(chargeId)}/refund`, {});
        refunded.push(chargeId);
      } catch {
        failed.push(chargeId);
      }
    }
    return { refunded, failed };
  }

  // ---------------------------------------------------------------- webhooks

  private _verifyWebhookToken(headers: Record<string, string | undefined>): void {
    const expected = process.env.ASAAS_WEBHOOK_TOKEN || '';
    const received =
      headers['asaas-access-token'] || headers['Asaas-Access-Token'] || '';
    if (!expected || !received) {
      throw new PaymentsWebhookVerificationError('Asaas webhook token missing');
    }
    // Hash both sides first (audit L4): comparing raw buffers leaked the
    // expected token's length through the early length check.
    const a = createHash('sha256').update(received).digest();
    const b = createHash('sha256').update(expected).digest();
    if (!timingSafeEqual(a, b)) {
      throw new PaymentsWebhookVerificationError('Asaas webhook token mismatch');
    }
  }

  async receiveWebhook(input: PaymentsWebhookInput): Promise<WebhookReceipt> {
    this._verifyWebhookToken(input.headers);
    let body: { id?: string; event?: string; payment?: AsaasPayment; subscription?: AsaasSubscription };
    try {
      body = JSON.parse(input.rawBody.toString('utf8'));
    } catch {
      throw new PaymentsWebhookVerificationError('Asaas webhook body is not JSON');
    }
    const eventType = body.event || 'unknown';
    // Audit billing M1: PAYMENT_CONFIRMED (card authorized) and the later
    // PAYMENT_RECEIVED (funds settled) are ONE paid fact for the same
    // charge. Canonicalizing the ledger id makes the second delivery a
    // deduped no-op instead of re-applying subscription.updated +
    // payment.succeeded (double tracking, pending-tier commit on the
    // prorated charge, nextDue recalculated from a later `now`).
    const isPaidFact =
      (eventType === 'PAYMENT_CONFIRMED' || eventType === 'PAYMENT_RECEIVED') &&
      !!body.payment?.id;
    // Audit L4: without the envelope id, type+payment collided across
    // distinct events for the same charge (the second was deduped away).
    // Hashing the raw body keeps redeliveries of the SAME event deduped
    // while distinct events get distinct ledger ids.
    const eventId = isPaidFact
      ? `asaas:payment-paid:${body.payment!.id}`
      : body.id ||
        `asaas:${eventType}:${createHash('sha256').update(input.rawBody).digest('hex')}`;
    const events = await this._translate(eventType, body.payment, body.subscription);
    if (events === 'unknown') {
      // Our marker, unrecognized event type (audit L4): acknowledge without
      // ledgering it as processed, and leave a trace so a new Asaas event
      // is visible instead of silently swallowed.
      console.warn(`[asaas] unrecognized webhook event type: ${eventType}`);
      return { eventId, eventType, events: [], skipRecord: true };
    }
    if (events === null) {
      // Foreign traffic on a shared Asaas account: acknowledge, record nothing.
      return { eventId, eventType, events: [], skipRecord: true };
    }
    return { eventId, eventType, events };
  }

  /**
   * Translate one Asaas event. Returns null for foreign traffic (no Organicat
   * marker on the payment or its subscription) so the receipt can skip the
   * ledger; an empty array for our events that need no state change.
   */
  private async _translate(
    eventType: string,
    payment?: AsaasPayment,
    subscriptionHint?: AsaasSubscription,
  ): Promise<NormalizedPaymentEvent[] | null | 'unknown'> {
    let subscription = subscriptionHint || null;
    let marker = parseMarker(payment?.externalReference) || parseMarker(subscription?.externalReference);
    const subscriptionId = payment?.subscription || subscription?.id;
    const needsSubscriptionState = [
      'PAYMENT_CREATED',
      'PAYMENT_CONFIRMED',
      'PAYMENT_RECEIVED',
    ].includes(eventType);
    if (!subscription && subscriptionId && (!marker || needsSubscriptionState)) {
      // Fetch even when the payment itself carries the marker: confirmed/
      // received must emit subscription.updated with the vendor's current
      // status/nextDueDate (first purchase creates the local row; payment
      // after grace reactivates it), and the payload may not embed the
      // subscription object. A lookup failure must throw: the webhook
      // answers 500 and Asaas redelivers, rather than us acknowledging a
      // payment we cannot place.
      subscription = await this._getSubscription(subscriptionId);
      marker = marker || parseMarker(subscription.externalReference);
    }
    if (!marker) {
      return null;
    }
    const customerRef = payment?.customer || subscription?.customer || '';
    const providerSubscriptionRef = subscriptionId;
    const amountCents = toCents(payment?.value);

    // Standalone prorated upgrade charge (F1-08): it is not the renewal.
    // Overdue/refund of it must not start grace or revoke the base plan —
    // the upgrade simply does not apply (refund policy is D08, operator-led).
    if (marker.prorateSubscriptionId) {
      if (eventType !== 'PAYMENT_CONFIRMED' && eventType !== 'PAYMENT_RECEIVED') {
        return [];
      }
      // Audit billing M1: a prorate marker without a positive target amount
      // must never PUT value 0 (free subscription). Refuse the event.
      if (!marker.amountCents || marker.amountCents <= 0) {
        return [];
      }
      const base = await this._getSubscription(marker.prorateSubscriptionId);
      const baseMarker = parseMarker(base.externalReference);
      if (!baseMarker) return null;
      const alreadyApplied =
        baseMarker.tier === marker.tier && baseMarker.period === marker.period;
      const periodSwitch = marker.period !== baseMarker.period;
      // Deterministic next due: a redelivery/replay after the PUT landed
      // keeps the vendor's nextDueDate instead of recomputing from `now`
      // (which diverged local state from the vendor, audit M1).
      let nextDue = parseAsaasDate(base.nextDueDate) || new Date();
      if (periodSwitch && !alreadyApplied) {
        nextDue = new Date();
        if (marker.period === 'YEARLY') nextDue.setUTCFullYear(nextDue.getUTCFullYear() + 1);
        else nextDue.setUTCMonth(nextDue.getUTCMonth() + 1);
      }
      const updatedMarker: AsaasMarker = {
        orgId: marker.orgId,
        identifier: marker.identifier,
        tier: marker.tier,
        period: marker.period,
        // Audit billing M2: a downgrade scheduled before this upgrade
        // survives it — it still applies at the next renewal payment.
        ...(baseMarker.pendingTier && baseMarker.pendingTier !== marker.tier
          ? {
              pendingTier: baseMarker.pendingTier,
              pendingPeriod: baseMarker.pendingPeriod || baseMarker.period,
            }
          : {}),
      };
      const amountCentsTarget = marker.amountCents;
      // Audit billing M1: NO vendor write during translation — this runs
      // before the orchestrator claims the event in the ledger, so a
      // redelivery of an already-processed event re-executed the PUT.
      // The write rides the event as a deferredVendorWrite and runs
      // inside the claim as a guarded effect. Idempotent: a replay after
      // the PUT sees the target already set and skips.
      const deferredVendorWrite = alreadyApplied
        ? undefined
        : async () => {
            await this._api('PUT', `/subscriptions/${encodeURIComponent(base.id)}`, {
              value: amountCentsTarget / 100,
              cycle: marker.period === 'YEARLY' ? 'YEARLY' : 'MONTHLY',
              ...(periodSwitch ? { nextDueDate: formatAsaasDate(nextDue) } : {}),
              description: subscriptionDescription(marker.tier, marker.period),
              externalReference: markerReference(updatedMarker),
            });
          };
      const state = this._toState(
        {
          ...base,
          value: amountCentsTarget / 100,
          ...(periodSwitch && !alreadyApplied
            ? { nextDueDate: formatAsaasDate(nextDue) }
            : {}),
        },
        updatedMarker,
        payment,
      );
      return [
        {
          type: 'subscription.updated',
          customerRef,
          orgIdHint: marker.orgId,
          state,
          isProration: true,
          ...(deferredVendorWrite ? { deferredVendorWrite } : {}),
        },
        {
          type: 'payment.succeeded',
          customerRef,
          ...(amountCents !== undefined ? { amountCents } : {}),
          currency: 'brl',
          isAddon: false,
          isProration: true,
          providerSubscriptionRef: base.id,
          subscriptionStatus: 'active',
        },
      ];
    }

    switch (eventType) {
      case 'PAYMENT_CREATED': {
        // Only the trial's first charge activates anything: access starts now,
        // payment is due at trial end. Ordinary renewal charges change nothing.
        if (
          marker.trialEndsAt &&
          marker.trialEndsAt.getTime() > Date.now() &&
          subscription &&
          payment?.status === 'PENDING'
        ) {
          return [
            {
              type: 'subscription.activated',
              customerRef,
              orgIdHint: marker.orgId,
              state: this._toState(subscription, marker, payment),
            },
          ];
        }
        return [];
      }
      case 'PAYMENT_CONFIRMED':
      case 'PAYMENT_RECEIVED': {
        const events: NormalizedPaymentEvent[] = [];
        if (subscription) {
          events.push({
            type: 'subscription.updated',
            customerRef,
            orgIdHint: marker.orgId,
            state: this._toState(subscription, marker, payment),
          });
        }
        events.push({
          type: 'payment.succeeded',
          customerRef,
          ...(amountCents !== undefined ? { amountCents } : {}),
          currency: 'brl',
          isAddon: false,
          ...(providerSubscriptionRef ? { providerSubscriptionRef } : {}),
          subscriptionStatus:
            subscription && (subscription.deleted || subscription.status !== 'ACTIVE')
              ? 'canceled'
              : 'active',
        });
        return events;
      }
      case 'PAYMENT_OVERDUE':
        return [
          {
            type: 'subscription.past_due',
            customerRef,
            ...(providerSubscriptionRef ? { providerSubscriptionRef } : {}),
          },
        ];
      case 'PAYMENT_REFUNDED':
      case 'PAYMENT_PARTIALLY_REFUNDED':
        return [
          {
            type: 'payment.refunded',
            customerRef,
            ...(payment?.id ? { providerChargeRef: payment.id } : {}),
            ...(providerSubscriptionRef ? { providerSubscriptionRef } : {}),
            isAddon: false,
            // Audit billing M13: a partial refund reports the refunded
            // amount, not the full charge value.
            ...((eventType === 'PAYMENT_PARTIALLY_REFUNDED'
              ? toCents(payment?.refundedValue)
              : amountCents) !== undefined
              ? {
                  amountCents:
                    eventType === 'PAYMENT_PARTIALLY_REFUNDED'
                      ? toCents(payment?.refundedValue)
                      : amountCents,
                }
              : {}),
            currency: 'brl',
            fullRefund: eventType === 'PAYMENT_REFUNDED',
          },
        ];
      case 'PAYMENT_CHARGEBACK_REQUESTED':
      case 'PAYMENT_CHARGEBACK_DISPUTE':
        return [
          {
            type: 'payment.disputed',
            customerRef,
            ...(payment?.id ? { providerChargeRef: payment.id } : {}),
            ...(providerSubscriptionRef ? { providerSubscriptionRef } : {}),
            isAddon: false,
            ...(amountCents !== undefined ? { amountCents } : {}),
            currency: 'brl',
          },
        ];
      case 'SUBSCRIPTION_DELETED':
        return [
          {
            type: 'subscription.canceled',
            customerRef,
            ...(providerSubscriptionRef ? { providerSubscriptionRef } : {}),
            identifier: marker.identifier,
            // Our own cancel-at-period-end deletes at the vendor while paid
            // access runs to the local cancelAt; this webhook must not tear
            // it down early. Without a future local cancelAt (operator
            // delete in the Asaas dashboard) the orchestrator still tears
            // down immediately.
            preservePaidTime: true,
          },
        ];
      // Known Asaas events that need no state change: ledgered as
      // processed (redelivery dedupes), unlike truly unknown types.
      case 'PAYMENT_DELETED':
      case 'PAYMENT_RESTORED':
      case 'SUBSCRIPTION_CREATED':
      case 'SUBSCRIPTION_UPDATED':
        return [];
      default:
        return 'unknown';
    }
  }
}

const _meta = new AsaasPaymentsAdapter((async () => {
  throw new Error('metadata instance');
}) as unknown as SafeFetchPort);

export const asaasPaymentsModule: ProviderModule<any, any> = {
  metadata: providerMetadata,
  manifest: {
    domain: 'payments',
    providerId: _meta.name,
    version: 'v1',
    displayName: 'Asaas',
    status: 'active',
    credentialFields: [],
    capabilities: _meta.capabilities,
    platformConnect: 'env',
    docsUrl: 'https://docs.asaas.com',
    webhookInstructions:
      'Asaas dashboard → Integrações → Webhooks → add `https://<backend>/payments/webhooks/asaas` with an access token of your choosing; paste that token into ASAAS_WEBHOOK_TOKEN and the API key into ASAAS_API_KEY (ASAAS_ENV=sandbox for the sandbox).',
  },
  create: (ctx: ProviderRuntimeContext) => new AsaasPaymentsAdapter(ctx.fetch),
};
