import { billingEnabled } from '@postmill-ai/helpers/billing/payments.env';
import { isOrgReadOnly } from './subscription.liveness';

/** Minimal subscription read the read-only check needs (leaf-read). */
export interface ReadOnlySubscriptionReader {
  getSubscriptionByOrganizationId(organizationId: string): Promise<{
    gracePeriodEnd?: Date | null;
    cancelAt?: Date | null;
    deletedAt?: Date | null;
  } | null>;
}

export const READ_ONLY_MESSAGE_PT_BR =
  'Sua assinatura não está ativa. Você pode consultar e exportar seus dados, mas criar, editar e publicar exige regularizar o plano em Cobrança.';

/**
 * Organicat F1-10: is this org in the read-only state right now? Billing
 * off (self-host) is never read-only. A missing reader (unit-test
 * construction without DI) fails open — production wiring provides
 * SubscriptionRepository from DatabaseModule, and the HTTP guard, public
 * API middleware, MCP check and publish-time check do not depend on this
 * helper.
 */
export async function orgIsReadOnly(
  reader: ReadOnlySubscriptionReader | undefined,
  organizationId: string,
  now: Date = new Date()
): Promise<boolean> {
  if (!reader || !billingEnabled()) {
    return false;
  }
  const subscription = await reader.getSubscriptionByOrganizationId(
    organizationId
  );
  return isOrgReadOnly(subscription, now);
}
