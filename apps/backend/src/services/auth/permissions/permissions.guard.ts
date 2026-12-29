import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  AppAbility,
  PermissionsService,
} from '@postmill-ai/backend/services/auth/permissions/permissions.service';
import {
  AbilityPolicy,
  CHECK_INTEGRATOR_POLICIES_KEY,
  CHECK_POLICIES_KEY,
} from '@postmill-ai/backend/services/auth/permissions/permissions.ability';
import { Organization } from '@prisma/client';
import { Request } from 'express';
import {
  AuthorizationActions,
  Sections,
  SubscriptionException,
} from './permission.exception.class';

/**
 * Organicat F1-10 — routes a read-only org (billing on, no live
 * subscription) may still mutate: regularizing payment, account/session
 * self-service, organization lifecycle (incl. deletion), notifications,
 * data export, operator/provisioning surfaces and inbound vendor webhooks.
 * Everything else that mutates — posts, channels, media, campaigns,
 * autopost, sets, signatures, webhooks CRUD/test/send, AI generation,
 * settings that configure paid automation — is blocked with 402, whether
 * or not the route carries `@CheckPolicies`. Reads (GET/HEAD/OPTIONS)
 * always pass: consulta e exportação dos próprios dados seguem liberadas.
 */
export const READ_ONLY_ALLOWED_PREFIXES = [
  '/auth',
  '/billing',
  '/user',
  '/organizations',
  '/notifications',
  '/announcements',
  '/admin',
  '/payments/webhooks',
  '/webhooks/comms',
  '/webhooks/email',
  '/media-jobs',
  '/integrations/meta',
  '/.well-known',
  '/public/modify-subscription',
  '/org-portability',
  // F9-03: LGPD rights (consent, erasure) are never billing-gated.
  '/privacy',
  '/settings/setup',
  '/stripe',
  '/health',
  '/monitor',
] as const;

/**
 * Revoking a public capability is a safety action, never billing-gated
 * (audit 2026-12-28 docs D-02): a read-only org must still be able to
 * disable its public calendar-share link. DELETE only — creating/renewing
 * (PUT) stays blocked here and plan-gated on the controller.
 */
export const READ_ONLY_ALLOWED_DELETE_PREFIXES = ['/calendar-share'] as const;

/** Export is a data right; importing into the org is a paid mutation. */
const READ_ONLY_BLOCKED_PREFIXES = ['/org-portability/import-uploads'] as const;

/**
 * Audit auth A3: minting persistent credentials is not account self-service.
 * A read-only org must not create/rotate API keys or OAuth apps (the keys
 * would survive regularization); revoking/deleting them stays allowed.
 * Federation install-template and enterprise url/delete-channel resolve
 * the org outside this guard (token/API key), so they check read-only in
 * their service/controller; their prefixes are no longer allowlisted here.
 */
const READ_ONLY_BLOCKED_CREDENTIAL_PREFIXES = [
  '/user/api-keys',
  '/user/oauth-app',
] as const;

/** GET routes that mutate (start a channel connect flow). */
const WRITE_LIKE_GET_PREFIXES = [
  '/integrations/social-connect',
  '/integrations/provider',
  '/public/v1/social',
] as const;

function normalizedPath(request: Request): string {
  let path = (request.path || '').toLowerCase();
  if (path.startsWith('/api/')) {
    path = path.slice(4);
  }
  return path;
}

function hasPrefix(path: string, prefixes: readonly string[]): boolean {
  return prefixes.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`)
  );
}

export function isReadOnlyBlockedRequest(request: Request): boolean {
  const method = (request.method || 'GET').toUpperCase();
  const path = normalizedPath(request);
  const mutating =
    !['GET', 'HEAD', 'OPTIONS'].includes(method) ||
    hasPrefix(path, WRITE_LIKE_GET_PREFIXES);
  if (!mutating) {
    return false;
  }
  if (hasPrefix(path, READ_ONLY_BLOCKED_PREFIXES)) {
    return true;
  }
  if (
    method !== 'DELETE' &&
    hasPrefix(path, READ_ONLY_BLOCKED_CREDENTIAL_PREFIXES)
  ) {
    return true;
  }
  if (method === 'DELETE' && hasPrefix(path, READ_ONLY_ALLOWED_DELETE_PREFIXES)) {
    return false;
  }
  // Commerce safety/LGPD actions (audit M9/M10): revoking a client-portal
  // link and erasing a CRM contact must work on a read-only org too.
  if (
    (method === 'POST' &&
      /^\/commerce\/brands\/[^/]+\/portal-links\/[^/]+\/revoke$/.test(path)) ||
    (method === 'DELETE' &&
      /^\/commerce\/brands\/[^/]+\/contacts\/[^/]+$/.test(path))
  ) {
    return false;
  }
  return !hasPrefix(path, READ_ONLY_ALLOWED_PREFIXES);
}

@Injectable()
export class PoliciesGuard implements CanActivate {
  constructor(
    private _reflector: Reflector,
    private _authorizationService: PermissionsService
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request: Request = context.switchToHttp().getRequest();
    if (request.path.indexOf('/api/inngest') > -1) {
      return true;
    }

    // Organicat F1-10 read-only enforcement, before the policy check and
    // before the connect-flow exemptions below: a suspended org must not
    // mutate through routes that carry no `@CheckPolicies` (autopost, sets,
    // signatures, post edits/tags/comments, webhook update/test/send, …)
    // nor start a channel connect. Only requests that resolved an org are
    // gated here; token-based public approval is gated in
    // CalendarShareService, scheduled publishing in post-publish/postSocial,
    // API keys/OAuth in PublicAuthMiddleware and MCP/agent in
    // checkAssistantAccess.
    const requestOrg = (request as any).org as Organization | undefined;
    if (
      requestOrg?.id &&
      isReadOnlyBlockedRequest(request) &&
      // A10: reuse the subscription auth resolution already put on
      // request.org instead of querying it again per mutation. Absent
      // relation (undefined) makes isReadOnly fall back to the query;
      // explicit null (no subscription row) is read-only without a query.
      (await this._authorizationService.isReadOnly(
        requestOrg.id,
        (requestOrg as any).subscription
      ))
    ) {
      throw new SubscriptionException({
        section: Sections.READ_ONLY,
        action: AuthorizationActions.Update,
      });
    }

    if (
      request.path.indexOf('/auth') > -1 ||
      request.path.indexOf('/integrations/social-connect') > -1 ||
      request.path.indexOf('/integrations/provider') > -1
    ) {
      return true;
    }

    // `@CheckPolicies` binds every caller. `@CheckIntegratorPolicies` binds
    // only API-key / pos_ OAuth callers: the dashboard consumes some public
    // routes (notably `/public/v1/analytics/*`) with a session cookie, so
    // those routes must stay ungated for the dashboard while still requiring
    // the plan entitlement from integrators.
    //
    // Public-API integrators (API key / pos_ OAuth token) keep the documented
    // analytics READ parity: read-only policies are waived. Mutations must
    // never skip the billing gate — POST /public/v1/posts still has to enforce
    // its API + POSTS_PER_MONTH policies, and analytics mutations require the
    // API entitlement. Stamped by PublicAuthMiddleware.
    const authSource = (request as any).authSource;
    const isIntegrator = !!authSource && authSource !== 'cookie';

    // Class-level @CheckPolicies (e.g. the Organicat brand workspaces'
    // [Read, BRANDS]) must bind too: reading only the handler made those
    // decorators decorative and left workspace GETs without any plan
    // policy (audit 2026-12-28, docs D-05). Merge handler + class and
    // dedupe identical tuples so a policy declared at both levels is
    // checked once.
    const merged = [
      ...(this._reflector.getAllAndMerge<AbilityPolicy[]>(CHECK_POLICIES_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) || []),
      ...(isIntegrator
        ? this._reflector.getAllAndMerge<AbilityPolicy[]>(
            CHECK_INTEGRATOR_POLICIES_KEY,
            [context.getHandler(), context.getClass()]
          ) || []
        : []),
    ];
    const seen = new Set<string>();
    const policyHandlers = merged.filter(([action, section]) => {
      const key = `${action}:${section}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    if (!policyHandlers.length) {
      return true;
    }

    const readOnlyPolicies = policyHandlers.every(
      ([action]) => action === AuthorizationActions.Read
    );
    if (isIntegrator && readOnlyPolicies) {
      return true;
    }

    // @ts-expect-error
    const { org }: { org: Organization } = request;

    const refreshChannelId = typeof request.query?.refresh === 'string' ? request.query.refresh : undefined;
    const videoRenderIdempotencyKey = typeof request.body?.idempotencyKey === 'string'
      ? request.body.idempotencyKey
      : undefined;

    // The v3.8.10 RBAC migration replaced UserOrganization.role with roleId → AppRole.
    // Resolve the member's role key from the loaded roleRef (preferred) or the legacy
    // users[0].users.role shape used by PublicAuthMiddleware.
    const membership = (org as any).users?.[0];
    const roleKey =
      membership?.roleRef?.key ??
      membership?.users?.role ??
      membership?.role ??
      'member';
    const ability = await this._authorizationService.check(
      org.id,
      org.createdAt,
      roleKey,
      policyHandlers,
      refreshChannelId,
      videoRenderIdempotencyKey
    );

    const item = policyHandlers.find(
      (handler) => !this.execPolicyHandler(handler, ability)
    );

    if (item) {
      throw new SubscriptionException({
        section: item[1],
        action: item[0],
      });
    }

    return true;
  }

  private execPolicyHandler(handler: AbilityPolicy, ability: AppAbility) {
    return ability.can(handler[0], handler[1]);
  }
}
