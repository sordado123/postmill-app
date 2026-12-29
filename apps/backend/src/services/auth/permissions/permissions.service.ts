import { Ability, AbilityBuilder, AbilityClass } from '@casl/ability';
import { Injectable } from '@nestjs/common';
import { SubscriptionService } from '@postmill-ai/nestjs-libraries/database/prisma/subscriptions/subscription.service';
import {
  mergeEffectiveLimits,
  resolvePlanOptions,
} from '@postmill-ai/nestjs-libraries/database/prisma/subscriptions/effective.limits';
import { getBillingMonthStart } from '@postmill-ai/nestjs-libraries/database/prisma/subscriptions/quota.limits';
import { PostsService } from '@postmill-ai/nestjs-libraries/database/prisma/posts/posts.service';
import { IntegrationService } from '@postmill-ai/nestjs-libraries/database/prisma/integrations/integration.service';
import dayjs from 'dayjs';
import { WebhooksService } from '@postmill-ai/nestjs-libraries/database/prisma/webhooks/webhooks.service';
import { OrganizationService } from '@postmill-ai/nestjs-libraries/database/prisma/organizations/organization.service';
import { BrandsRepository } from '@postmill-ai/nestjs-libraries/database/prisma/brands/brands.repository';
import { WatchlistRepository } from '@postmill-ai/nestjs-libraries/database/prisma/watchlist/watchlist.repository';
import { StorageService } from '@postmill-ai/nestjs-libraries/database/prisma/storage/storage.service';
import { StorageProviderType } from '@prisma/client';
import { AiSettingsRepository } from '@postmill-ai/nestjs-libraries/database/prisma/ai-settings/ai-settings.repository';
import { AuthorizationActions, Sections } from './permission.exception.class';
import { billingEnabled } from '@postmill-ai/helpers/billing/payments.env';
import {
  isOrgReadOnly,
  SubscriptionLivenessColumns,
} from '@postmill-ai/nestjs-libraries/database/prisma/subscriptions/subscription.liveness';

export type AppAbility = Ability<[AuthorizationActions, Sections]>;



@Injectable()
export class PermissionsService {
  constructor(
    private _subscriptionService: SubscriptionService,
    private _postsService: PostsService,
    private _integrationService: IntegrationService,
    private _webhooksService: WebhooksService,
    private _organizationService: OrganizationService,
    private _brandsRepository: BrandsRepository,
    private _watchlistRepository: WatchlistRepository,
    private _storageService: StorageService,
    // layering: sanctioned leaf-read — the F4 video-export gate counts in-flight
    // AIMediaJob rows. AiSettingsRepository takes only PrismaRepository delegates
    // (no service back-edge), so there is no DI cycle; routing through a service
    // would add a hop with no behavior of its own.
    private _aiSettingsRepository: AiSettingsRepository
  ) {}

  /**
   * Organicat F1-10 read-only state: billing on and no live subscription
   * (never subscribed, period/trial ended, or grace lapsed). The global
   * PoliciesGuard blocks mutations for such orgs on every route; reads,
   * export, billing and data-rights routes stay open via its allowlist.
   */
  async isReadOnly(
    orgId: string,
    preloadedSubscription?: SubscriptionLivenessColumns | null
  ): Promise<boolean> {
    if (!billingEnabled()) {
      return false;
    }
    // A10 (audit 2026-12-28): auth resolution already loaded the org's
    // subscription into request.org (getOrgsByUserId / getUserOrg / API-key
    // and OAuth credential lookups all select the liveness columns), so a
    // mutation must not pay a second subscription query just for this gate.
    // `undefined` means "not loaded" (org resolved by a path that did not
    // select the relation) and falls back to the query; an explicit `null`
    // means "loaded, no subscription row" and is read-only. A partial row
    // missing liveness columns is never trusted — a narrow select would
    // make a lapsed trial/grace row look live — it also falls back.
    // Equivalence with the query path: getSubscriptionByOrganizationId
    // filters deletedAt=null, so a soft-deleted row reads as null there and
    // as deletedAt!=null here; isOrgReadOnly is true either way.
    if (
      preloadedSubscription === null ||
      (preloadedSubscription !== undefined &&
        'provider' in preloadedSubscription &&
        'trialEndsAt' in preloadedSubscription &&
        'gracePeriodEnd' in preloadedSubscription &&
        'cancelAt' in preloadedSubscription &&
        'deletedAt' in preloadedSubscription)
    ) {
      return isOrgReadOnly(preloadedSubscription);
    }
    const subscription =
      await this._subscriptionService.getSubscriptionByOrganizationId(orgId);
    return isOrgReadOnly(subscription);
  }

  async getPackageOptions(orgId: string) {
    const subscription =
      await this._subscriptionService.getSubscriptionByOrganizationId(orgId);

    // Tier + dunning grace live in the shared resolver so batch quota checks
    // (e.g. bulk create) and this guard can never disagree on the baseline.
    return resolvePlanOptions(subscription, billingEnabled());
  }

  async getEffectiveLimits(orgId: string) {
    const { subscription, options } = await this.getPackageOptions(orgId);
    const mounted = await this._storageService.getMountedConfigs(orgId);
    const byoStorageActive = mounted.some(
      (c) => c.type !== StorageProviderType.LOCAL
    );

    return {
      subscription,
      options: mergeEffectiveLimits(options, subscription),
      byoStorageActive,
    };
  }

  private async calculateVideoExportAllowance(
    orgId: string,
    createdAt: Date,
    subscriptionCreatedAt: Date | undefined,
    limit: number
  ) {
    const checkFrom = getBillingMonthStart(subscriptionCreatedAt || createdAt);
    // F4 TOCTOU: the credit is recorded only after the async render
    // completes, so jobs still in flight must count toward the cap —
    // otherwise concurrent renders at the cap all read a stale count.
    const [used, inFlight] = await Promise.all([
      this._subscriptionService.getCreditsFrom(
        orgId,
        checkFrom,
        'video_export'
      ),
      this._aiSettingsRepository.countInFlightVideoExports(
        orgId,
        checkFrom.toDate()
      ),
    ]);
    return {
      used,
      inFlight,
      available: Math.max(0, limit - used - inFlight),
    };
  }

  async getVideoExportAllowance(orgId: string, createdAt: Date) {
    if (!billingEnabled()) {
      return { used: 0, inFlight: 0, available: null };
    }
    const { subscription, options } = await this.getEffectiveLimits(orgId);
    return this.calculateVideoExportAllowance(
      orgId,
      createdAt,
      subscription?.createdAt,
      options.video_exports
    );
  }

  async check(
    orgId: string,
    created_at: Date,
    permission: 'USER' | 'ADMIN' | 'SUPERADMIN',
    requestedPermission: Array<[AuthorizationActions, Sections]>,
    refreshChannelId?: string,
    videoRenderIdempotencyKey?: string
  ) {
    const { can, build } = new AbilityBuilder<
      Ability<[AuthorizationActions, Sections]>
    >(Ability as AbilityClass<AppAbility>);

    if (
      requestedPermission.length === 0 ||
      !billingEnabled()
    ) {
      for (const [action, section] of requestedPermission) {
        can(action, section);
      }
      return build({
        detectSubjectType: (item) =>
          // @ts-ignore
          item.constructor,
      });
    }

    const { subscription, options } = await this.getEffectiveLimits(orgId);

    for (const [action, section] of requestedPermission) {
      // check for the amount of channels
      if (section === Sections.CHANNEL) {
        // Refreshing an existing channel doesn't add a new one, so skip the limit check
        // but only if the channel actually belongs to this org
        if (refreshChannelId) {
          const existingIntegration =
            await this._integrationService.getIntegrationById(
              orgId,
              refreshChannelId
            );
          if (existingIntegration) {
            can(action, section);
            continue;
          }
        }

        const totalChannels = (
          await this._integrationService.getIntegrationsList(orgId)
        ).filter((f) => !f.refreshNeeded).length;

        // options.channel is the effective merged limit (totalChannels +
        // extraChannels, overrides applied) — never the -10 sentinel here.
        if (options.channel > totalChannels) {
          can(action, section);
          continue;
        }
      }

      if (section === Sections.WEBHOOKS) {
        const totalWebhooks = await this._webhooksService.getTotal(orgId);
        if (totalWebhooks < options.webhooks) {
          can(AuthorizationActions.Create, section);
          continue;
        }
      }

      // check for posts per month
      if (section === Sections.POSTS_PER_MONTH) {
        // Only creating scheduled/published posts consumes the monthly
        // allowance. Reads, edits, and deletions must stay available at the
        // cap so an org can still inspect, manage, and clean up what it has
        // already scheduled (e.g. campaigns). Mirrors TEAM_MEMBERS/BRANDS.
        if (action !== AuthorizationActions.Create) {
          can(action, section);
          continue;
        }
        const createdAt =
          subscription?.createdAt || created_at;
        const totalMonthPast = Math.abs(
          dayjs(createdAt).diff(dayjs(), 'month')
        );
        const checkFrom = dayjs(createdAt).add(totalMonthPast, 'month');
        const count = await this._postsService.countPostsFromDay(
          orgId,
          checkFrom.toDate()
        );

        if (count < options.posts_per_month) {
          can(action, section);
          continue;
        }
      }

      if (section === Sections.TEAM_MEMBERS) {
        // Seat capacity only gates operations that ADD an enabled membership.
        // Reads, role management, and removals must stay available at and above
        // the cap; otherwise an owner cannot reduce seat usage to restore access.
        if (action !== AuthorizationActions.Create) {
          can(action, section);
          continue;
        }
        const team = await this._organizationService.getTeam(orgId);
        // Count only ENABLED seats — a disabled member (e.g. one pruned on downgrade) must
        // not consume the cap, or an entitled active invite would be wrongly blocked.
        const totalMembers =
          team?.users?.filter((u: { disabled?: boolean }) => !u.disabled).length ?? 0;
        if (totalMembers < options.team_members) {
          can(action, section);
          continue;
        }
      }

      // Media management is not a billed dimension — any authenticated org
      // member may manage their org's media. The guard still enforces auth +
      // org resolution; this branch just keeps MEDIA from being paywalled.
      if (section === Sections.MEDIA) {
        can(action, section);
        continue;
      }

      if (section === Sections.BRANDS) {
        if (action !== AuthorizationActions.Create) {
          can(action, section);
          continue;
        }
        const totalBrands = await this._brandsRepository.countBrands(orgId);
        if (totalBrands < options.brand_kits) {
          can(action, section);
          continue;
        }
      }

      if (section === Sections.CAMPAIGNS && options.campaigns) {
        can(action, section);
        continue;
      }

      if (section === Sections.PDF_REPORTS && options.pdf_reports) {
        can(action, section);
        continue;
      }

      if (section === Sections.EXTERNAL_LINK && options.external_link) {
        can(action, section);
        continue;
      }

      // Audit channels M7: pricing.approvals (Profissional+) was defined but
      // never enforced; approve/reject/promote ran on POSTS_PER_MONTH Update,
      // which never blocks.
      if (section === Sections.APPROVALS && options.approvals) {
        can(action, section);
        continue;
      }

      // Organicat plan gates (decision 2026-12-28): F5 Inteligência + F7
      // Piloto from Profissional; F6 Estúdio + F8 agência/multicliente from
      // Agência. Boolean flags in the pricing catalog, same shape as
      // CAMPAIGNS/APPROVALS. Controllers gate mutations (and the consolidated
      // agency read); existing-data reads and safety actions stay open.
      if (section === Sections.INTELLIGENCE && options.intelligence) {
        can(action, section);
        continue;
      }

      if (section === Sections.PILOT && options.pilot) {
        can(action, section);
        continue;
      }

      if (section === Sections.STUDIO && options.studio) {
        can(action, section);
        continue;
      }

      if (section === Sections.AGENCY && options.agency) {
        can(action, section);
        continue;
      }

      if (section === Sections.API && options.api) {
        can(action, section);
        continue;
      }

      if (section === Sections.MCP && options.mcp) {
        can(action, section);
        continue;
      }

      if (section === Sections.BYO_STORAGE && options.byo_storage) {
        can(action, section);
        continue;
      }

      if (section === Sections.COMPETITORS) {
        const totalCompetitors =
          await this._watchlistRepository.countByOrg(orgId);
        if (totalCompetitors < options.competitors) {
          can(action, section);
          continue;
        }
      }

      if (section === Sections.VIDEO_EXPORTS) {
        if (action === AuthorizationActions.Create && videoRenderIdempotencyKey) {
          const existing = await this._aiSettingsRepository.getMediaJobByIdempotencyKey(
            orgId,
            videoRenderIdempotencyKey
          );
          if (
            existing?.provider === 'chromium-ffmpeg' &&
            existing.operation === 'video' &&
            existing.creditType === 'video_export'
          ) {
            can(action, section);
            continue;
          }
        }
        const { available } = await this.calculateVideoExportAllowance(
          orgId,
          created_at,
          subscription?.createdAt,
          options.video_exports
        );
        if (available > 0) {
          can(action, section);
          continue;
        }
      }

      if (section === Sections.STORAGE) {
        // Storage is a plan capability, not a per-request byte gate here: the
        // guard runs before the folder/body is parsed (multipart uploads), so
        // it cannot tell a BYO destination from a platform/root one. The
        // destination-aware hosted cap is enforced where that resolution is
        // available — StorageService.assertWithinQuota /
        // assertWithinProviderQuota — so mounting a BYO bucket can never waive
        // the cap for a platform write.
        if (options.storage_gb > 0 || options.byo_storage) {
          can(action, section);
          continue;
        }
      }
    }

    return build({
      detectSubjectType: (item) =>
        // @ts-ignore
        item.constructor,
    });
  }
}
