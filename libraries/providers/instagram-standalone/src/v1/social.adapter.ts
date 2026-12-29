import {
  AnalyticsWindowOptions,
  AuthTokenDetails,
  ChannelSetupDescriptor,
  ClientInformation,
  INSTAGRAM_ANALYTICS_MAX_WINDOW_DAYS,
  PostDetails,
  PostResponse,
  SocialProvider,
} from '@postmill-ai/provider-kernel';
import { makeId, makeOauthState } from '@postmill-ai/provider-kernel';
import dayjs from 'dayjs';
import {
  SocialAbstract,
  ValidityMedia,
} from '@postmill-ai/provider-kernel';
import { InstagramDto } from '@postmill-ai/provider-kernel';
import { InstagramProvider } from '@postmill-ai/provider-kernel';
import { hasExtension } from '@postmill-ai/helpers/utils/has.extension';
import { Integration } from '@prisma/client';
import { Rules } from '@postmill-ai/provider-kernel';
import { classifyMetaToken } from '@postmill-ai/provider-kernel';
import { Logger } from '@nestjs/common';

import { metadata as providerMetadata } from './metadata';
@Rules(
  "Instagram should have at least one attachment, if it's a story, it can have only one picture"
)
export class InstagramStandaloneProvider
  extends SocialAbstract
  implements SocialProvider
{
  private _instagramProvider: InstagramProvider | undefined;
  private get instagramProvider(): InstagramProvider {
    if (!this._instagramProvider) {
      this._instagramProvider = new InstagramProvider();
    }
    return this._instagramProvider;
  }
  identifier = 'instagram-standalone';
  name = 'Instagram\n(Standalone)';
  // Two-step in both modes: unified login can share several IG accounts
  // (pick one); legacy Instagram Login shares exactly one (confirm it).
  isBetweenSteps = true;
  refreshCron = true;
  scopes = [
    'instagram_business_basic',
    'instagram_business_content_publish',
    'instagram_business_manage_comments',
    'instagram_business_manage_insights',
  ];
    override maxConcurrentJob = 200; // Instagram standalone has stricter limits
  analyticsMaxWindowDays = INSTAGRAM_ANALYTICS_MAX_WINDOW_DAYS;
  dto = InstagramDto;
  private readonly logger = new Logger(InstagramStandaloneProvider.name);

  // Beginner-friendly setup metadata for the per-tenant "Add channel" form.
  // The default callback URL is computed by the catalog
  // (IntegrationManager.getSocialProviderCatalog) — do NOT hardcode it here.
  override setupDescriptor: ChannelSetupDescriptor = {
    authType: 'oauth2',
    credentialFields: [
      {
        key: 'clientId',
        label: 'Meta App ID',
        placeholder: 'e.g. 1234567890123456',
        help: 'Unified login (new apps): Meta for Developers → your app → App settings → Basic → App ID. Legacy Instagram Login apps: the Instagram App ID instead.',
      },
      {
        key: 'clientSecret',
        label: 'Meta App Secret',
        secret: true,
        help: 'Unified login (new apps): App settings → Basic → App Secret. Legacy Instagram Login apps: the Instagram App Secret instead.',
      },
      {
        // Extra keys persist into the org config's encrypted additionalConfig
        // JSON; optional = empty is not persisted (legacy Instagram Login).
        key: 'configId',
        label: 'Configuration ID (unified login)',
        optional: true,
        help: 'Meta for Developers → your app → Facebook Login for Business → Configurations → the "Instagram API (Unified Login)" configuration ID. Required for new Meta apps; leave empty only for legacy Instagram Login apps.',
      },
    ],
    portalUrl: 'https://developers.facebook.com/apps',
    portalLabel: 'Meta for Developers',
    callbackInstructions:
      'In Meta for Developers → your app → Facebook Login for Business → Settings, add this URL to the Valid OAuth Redirect URIs list (legacy Instagram Login apps: Instagram → API setup with Instagram Login → Business login settings).',
    setupSteps: [
      'Open Meta for Developers and create an app owned by a business portfolio, or pick an existing one.',
      'Add the "Manage messaging & content on Instagram" use case and open "API setup with Unified login".',
      'Create the unified-login configuration (system-user token, Instagram accounts asset; remove ads permissions/assets if you do not run ads) and copy its Configuration ID.',
      'Under Facebook Login for Business → Settings, add the callback URL shown below to the Valid OAuth Redirect URIs list.',
      'Copy the Meta App ID, App Secret and Configuration ID into the fields below.',
      'Make sure the Instagram account you connect is a professional (Business or Creator) account in the business portfolio.',
    ],
  };

  editor = 'normal' as const;
  maxLength() {
    return 2200;
  }

  private _buildRedirectUri(pathSuffix: string): string {
    const frontendUrl = process.env.FRONTEND_URL || '';
    if (!frontendUrl) {
      throw new Error(
        `FRONTEND_URL is not configured (provider: ${this.identifier})`
      );
    }
    if (!frontendUrl.toLowerCase().startsWith('https://')) {
      throw new Error(
        `FRONTEND_URL must use HTTPS for OAuth redirects (provider: ${this.identifier})`
      );
    }
    const redirectUri = `${frontendUrl.replace(/\/+$/, '')}${pathSuffix}`;
    if (!this._isAllowedReturnUrl(redirectUri)) {
      throw new Error(
        `OAuth redirect URI ${redirectUri} is not allowed for provider ${this.identifier}. Add the origin to INTEGRATION_RETURN_URL_ALLOWLIST or set a secure FRONTEND_URL.`
      );
    }
    return redirectUri;
  }

  private _isAllowedReturnUrl(url: string): boolean {
    if (!url || typeof url !== 'string' || !url.toLowerCase().startsWith('https://')) {
      return false;
    }
    try {
      const parsed = new URL(url);
      if (parsed.username || parsed.password) {
        return false;
      }
      const hostname = parsed.hostname.toLowerCase();
      if (
        hostname === 'localhost' ||
        hostname === '127.0.0.1' ||
        hostname === '::1' ||
        hostname === '[::1]' ||
        hostname.endsWith('.local') ||
        hostname.endsWith('.internal') ||
        hostname.endsWith('.lan') ||
        /^10\./.test(hostname) ||
        /^172\.(1[6-9]|2\d|3[01])\./.test(hostname) ||
        /^192\.168\./.test(hostname) ||
        /^169\.254\./.test(hostname)
      ) {
        return false;
      }
      const origin = parsed.origin.toLowerCase().replace(/\/+$/, '');
      const allowlist = (process.env.INTEGRATION_RETURN_URL_ALLOWLIST || '')
        .split(',')
        .map((s) => s.trim().toLowerCase().replace(/\/+$/, ''))
        .filter(Boolean);
      if (allowlist.includes(origin)) {
        return true;
      }
      const frontendOrigin = (process.env.FRONTEND_URL || '')
        .replace(/\/+$/, '')
        .toLowerCase();
      return origin === frontendOrigin;
    } catch {
      return false;
    }
  }

  override async checkValidity(
    [firstPost]: Array<ValidityMedia[]>,
    settings: any
  ): Promise<string | true> {
    if (!firstPost?.length) {
      return 'Should have at least one media';
    }
    if (settings?.is_trial_reel) {
      if ((firstPost?.length ?? 0) > 1) {
        return 'Trial Reels can only have one video';
      }
      const hasVideo = firstPost?.some(
        (f) => hasExtension(f?.path, 'mp4')
      );
      if (!hasVideo) {
        return 'Trial Reels must be a video';
      }
    }
    return true;
  }

  public override handleErrors(
    body: string,
    status: number
  ):
    | { type: 'refresh-token' | 'bad-body' | 'retry'; value: string }
    | undefined {
    return this.instagramProvider.handleErrors(body, status);
  }

  // Instagram comments expose no likes edge (unlike Facebook Page comments), so
  // the inbox must not offer a Like action that can only fail. Re-enable only if
  // Meta documents a supported comment-like endpoint.
  override get commentsCapabilities() {
    return { read: true, reply: true, like: false };
  }


  // ---- Unified login (Meta, new apps) vs legacy Instagram Login ----
  // Presence of a Facebook Login for Business Configuration ID selects the
  // unified flow: facebook.com dialog with config_id, Business Integration
  // System User token, graph.facebook.com, instagram_* permissions, accounts
  // discovered via /me/assigned_instagram_accounts. Without it, the legacy
  // Instagram Login flow (instagram.com/oauth, instagram_business_*) runs
  // unchanged for apps created before Meta retired that setup.
  static readonly UNIFIED_SCOPES = [
    'instagram_basic',
    'instagram_content_publish',
    'instagram_manage_comments',
    'instagram_manage_messages',
  ];

  private _isUnified(clientInformation?: ClientInformation): boolean {
    return !!clientInformation?.configId;
  }

  // Facebook Graph tokens: EAA… (user) / EAG… (system user). Anything else
  // (IGAA…) is a legacy Instagram Login token.
  static isUnifiedToken(token: string): boolean {
    const kind = classifyMetaToken(token);
    return kind === 'system-user' || kind === 'user';
  }

  private _graphHost(
    clientInformation?: ClientInformation,
    accessToken?: string
  ): string {
    if (this._isUnified(clientInformation)) return 'graph.facebook.com';
    // Token-shape fallback for callers that pass no client information:
    // unified tokens are Facebook Graph tokens — user tokens start EAA…,
    // Business Integration System User tokens start EAG… (verified live
    // 2026-12-29: checking only EAA sent system-user tokens down the legacy
    // graph.instagram.com path, which rejects them with code 190 and made
    // pages() return empty). Legacy Instagram Login tokens are IGAA….
    if (accessToken && InstagramStandaloneProvider.isUnifiedToken(accessToken))
      return 'graph.facebook.com';
    return 'graph.instagram.com';
  }

  private async _assignedInstagramAccounts(accessToken: string) {
    const accounts: any[] = [];
    let next: string | undefined =
      `https://graph.facebook.com/v20.0/me/assigned_instagram_accounts` +
      `?fields=id,username,name,profile_picture_url&limit=100&access_token=${accessToken}`;
    let depth = 0;
    while (next && depth < 100) {
      const response = await (
        await this.fetch(next, {}, this.identifier)
      ).json();
      if (Array.isArray(response?.data)) accounts.push(...response.data);
      next = response?.paging?.next;
      depth++;
    }
    if (accounts.length) return accounts;
    // Cross-portfolio fallback: when the Page/IG account lives in another
    // business portfolio and was shared with the app's portfolio, the IG
    // account may not appear as "assigned" to the system user, but the
    // shared Page still shows in /me/accounts with its linked IG account.
    try {
      const response = await (
        await this.fetch(
          `https://graph.facebook.com/v20.0/me/accounts` +
            `?fields=id,name,instagram_business_account{id,username,name,profile_picture_url}` +
            `&limit=100&access_token=${accessToken}`,
          {},
          this.identifier
        )
      ).json();
      for (const page of response?.data || []) {
        const ig = page?.instagram_business_account;
        if (ig?.id && !accounts.some((a: any) => String(a.id) === String(ig.id))) {
          accounts.push(ig);
        }
      }
    } catch {
      // Assigned-accounts result (empty) stands; caller reports no account.
    }
    return accounts;
  }

  // Two-step selection list. Unified: every IG account the client shared.
  // Legacy: the single account behind the token.
  async pages(token: string) {
    const [accessToken] = token.split('___');
    if (InstagramStandaloneProvider.isUnifiedToken(accessToken)) {
      const accounts = await this._assignedInstagramAccounts(accessToken);
      return accounts.map((a: any) => ({
        pageId: a.id,
        id: a.id,
        name: a.name || a.username || a.id,
        picture: { data: { url: a.profile_picture_url || '' } },
      }));
    }
    const me = await (
      await this.fetch(
        `https://graph.instagram.com/v21.0/me?fields=id,user_id,username,name,profile_picture_url&access_token=${accessToken}`,
        {},
        this.identifier
      )
    ).json();
    return [
      {
        pageId: me.user_id,
        id: me.user_id,
        name: me.name || me.username || me.user_id,
        picture: { data: { url: me.profile_picture_url || '' } },
      },
    ];
  }

  async fetchPageInformation(token: string, data: { pageId: string; id: string }) {
    const [accessToken] = token.split('___');
    const selectedId = String(data.id || data.pageId || '');
    if (InstagramStandaloneProvider.isUnifiedToken(accessToken)) {
      const accounts = await this._assignedInstagramAccounts(accessToken);
      const account = accounts.find((a: any) => String(a.id) === selectedId);
      if (!account) {
        throw new Error(
          'A conta do Instagram selecionada não foi compartilhada. Reconecte e compartilhe essa conta na tela da Meta.'
        );
      }
      return {
        id: account.id,
        name: account.name || account.username || account.id,
        picture: account.profile_picture_url || '',
        access_token: accessToken,
        username: account.username || '',
      };
    }
    const me = await (
      await this.fetch(
        `https://graph.instagram.com/v21.0/me?fields=id,user_id,username,name,profile_picture_url&access_token=${accessToken}`,
        {},
        this.identifier
      )
    ).json();
    if (selectedId && String(me.user_id) !== selectedId) {
      throw new Error('Selected Instagram account does not match the connected account');
    }
    return {
      id: me.user_id,
      name: me.name || me.username || me.user_id,
      picture: me.profile_picture_url || '',
      access_token: accessToken,
      username: me.username || '',
    };
  }

  async refreshToken(
    refresh_token: string,
    clientInformation?: ClientInformation
  ): Promise<AuthTokenDetails> {
    // Unified-login system-user tokens are configured to never expire and
    // have no refresh endpoint; re-report the same token. The channel's
    // stored account id is preserved by the caller on refresh.
    if (this._isUnified(clientInformation) || InstagramStandaloneProvider.isUnifiedToken(refresh_token)) {
      return {
        id: '',
        name: '',
        accessToken: refresh_token,
        refreshToken: refresh_token,
        expiresIn: dayjs().add(3650, 'days').unix() - dayjs().unix(),
        picture: '',
        username: '',
      };
    }
    const { access_token } = await (
      await this.fetch(
        `https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${refresh_token}`,
        {},
        this.identifier
      )
    ).json();

    const {
      id,
      user_id,
      name,
      username,
      profile_picture_url = '',
    } = await (
      await this.fetch(
        `https://graph.instagram.com/v21.0/me?fields=id,user_id,username,name,profile_picture_url&access_token=${access_token}`,
        {},
        this.identifier
      )
    ).json();

    return {
      id: user_id,
      ...(id ? { rootId: String(id) } : {}),
      name,
      accessToken: access_token,
      refreshToken: access_token,
      expiresIn: dayjs().add(58, 'days').unix() - dayjs().unix(),
      picture: profile_picture_url || '',
      username,
    };
  }

  async generateAuthUrl(clientInformation?: ClientInformation) {
    const state = makeOauthState();
    if (this._isUnified(clientInformation)) {
      return {
        url:
          'https://www.facebook.com/v20.0/dialog/oauth' +
          `?client_id=${clientInformation?.client_id || ''}` +
          `&config_id=${encodeURIComponent(clientInformation!.configId!)}` +
          `&redirect_uri=${encodeURIComponent(
            this._buildRedirectUri('/integrations/social/instagram-standalone')
          )}` +
          '&response_type=code&prompt=login' +
          `&state=${state}`,
        codeVerifier: makeId(10),
        state,
      };
    }
    return {
      url:
        `https://www.instagram.com/oauth/authorize?enable_fb_login=0&client_id=${
          clientInformation?.client_id || ''
        }&redirect_uri=${encodeURIComponent(
          this._buildRedirectUri('/integrations/social/instagram-standalone')
        )}&response_type=code&scope=${encodeURIComponent(
          this.scopes.join(',')
        )}` + `&state=${state}`,
      codeVerifier: makeId(10),
      state,
    };
  }

  async authenticate(
    params: {
      code: string;
      codeVerifier: string;
      refresh: string;
    },
    clientInformation?: ClientInformation
  ) {
    if (this._isUnified(clientInformation)) {
      return this._authenticateUnified(params, clientInformation);
    }
    const formData = new FormData();
    formData.append('client_id', clientInformation?.client_id || '');
    formData.append('client_secret', clientInformation?.client_secret || '');
    formData.append('grant_type', 'authorization_code');
    formData.append(
      'redirect_uri',
      this._buildRedirectUri('/integrations/social/instagram-standalone')
    );
    formData.append('code', params.code);

    const getAccessToken = await (
      await this.fetch(
        'https://api.instagram.com/oauth/access_token',
        {
          method: 'POST',
          body: formData,
        },
        this.identifier
      )
    ).json();

    const { access_token, expires_in, ...all } = await (
      await this.fetch(
        'https://graph.instagram.com/access_token' +
          '?grant_type=ig_exchange_token' +
          `&client_id=${clientInformation?.client_id || ''}` +
          `&client_secret=${clientInformation?.client_secret || ''}` +
          `&access_token=${getAccessToken.access_token}`,
        {},
        this.identifier
      )
    ).json();

    this.checkScopes(this.scopes, getAccessToken.permissions);

    // `user_id` is the Instagram professional account id (what the content
    // APIs address); `id` is the app-scoped id Meta uses in its deauthorize /
    // data-deletion callbacks — keep both.
    const { id, user_id, name, username, profile_picture_url } = await (
      await this.fetch(
        `https://graph.instagram.com/v21.0/me?fields=id,user_id,username,name,profile_picture_url&access_token=${access_token}`,
        {},
        this.identifier
      )
    ).json();

    return {
      id: user_id,
      ...(id ? { rootId: String(id) } : {}),
      name,
      accessToken: access_token,
      refreshToken: access_token,
      expiresIn: dayjs().add(58, 'days').unix() - dayjs().unix(),
      picture: profile_picture_url,
      username,
    };
  }


  private async _authenticateUnified(
    params: { code: string; codeVerifier: string; refresh: string },
    clientInformation?: ClientInformation
  ) {
    const { access_token, expires_in } = await (
      await this.fetch(
        'https://graph.facebook.com/v20.0/oauth/access_token' +
          `?client_id=${clientInformation?.client_id || ''}` +
          `&redirect_uri=${encodeURIComponent(
            this._buildRedirectUri('/integrations/social/instagram-standalone')
          )}` +
          `&client_secret=${clientInformation?.client_secret || ''}` +
          `&code=${params.code}`,
        {},
        this.identifier
      )
    ).json();

    if (!access_token) {
      throw new Error(
        'A Meta não retornou um token de acesso. Confira App ID/Secret e Configuration ID e tente conectar de novo.'
      );
    }

    const { data } = await (
      await this.fetch(
        `https://graph.facebook.com/v20.0/me/permissions?access_token=${access_token}`,
        {},
        this.identifier
      )
    ).json();
    const permissions = (data || [])
      .filter((d: any) => d.status === 'granted')
      .map((d: any) => d.permission);
    // instagram_manage_messages is requested by the configuration but a
    // channel can publish/moderate without DM access; require the core three.
    this.checkScopes(
      InstagramStandaloneProvider.UNIFIED_SCOPES.slice(0, 3),
      permissions
    );

    // One unified-login token per client business; Meta's Token Management
    // API needs this id to refresh/revoke it — persist alongside the token.
    const me = await (
      await this.fetch(
        `https://graph.facebook.com/v20.0/me?fields=client_business_id&access_token=${access_token}`,
        {},
        this.identifier
      )
    ).json().catch(() => ({}));
    const accounts = await this._assignedInstagramAccounts(access_token);
    if (!accounts.length) {
      throw new Error(
        'Nenhuma conta do Instagram foi compartilhada. Reconecte e compartilhe uma conta profissional do Instagram na tela da Meta.'
      );
    }
    // First shared account seeds the two-step selection; fetchPageInformation
    // finalizes whichever account the user picks.
    const [first] = accounts;
    return {
      id: first.id,
      name: first.name || first.username || first.id,
      accessToken: access_token,
      refreshToken: access_token,
      // System-user tokens are configured to never expire (expires_in is
      // absent/0 then); report a far-future expiry so refresh cron leaves
      // the channel alone. A finite expires_in is honoured as-is.
      expiresIn:
        expires_in && expires_in > 0
          ? expires_in
          : dayjs().add(3650, 'days').unix() - dayjs().unix(),
      picture: first.profile_picture_url || '',
      username: first.username || '',
      ...(me?.client_business_id
        ? { clientBusinessId: String(me.client_business_id) }
        : {}),
    };
  }

  async post(
    id: string,
    accessToken: string,
    postDetails: PostDetails<InstagramDto>[],
    integration: Integration,
    clientInformation?: ClientInformation
  ): Promise<PostResponse[]> {
    return this.instagramProvider.post(
      id,
      accessToken,
      postDetails,
      integration,
      clientInformation,
      this._graphHost(clientInformation, accessToken)
    );
  }

  async comment(
    id: string,
    postId: string,
    lastCommentId: string | undefined,
    accessToken: string,
    postDetails: PostDetails<InstagramDto>[],
    integration: Integration,
    clientInformation?: ClientInformation
  ): Promise<PostResponse[]> {
    return this.instagramProvider.comment(
      id,
      postId,
      lastCommentId,
      accessToken,
      postDetails,
      integration,
      clientInformation,
      this._graphHost(clientInformation, accessToken)
    );
  }

  async analytics(
    id: string,
    accessToken: string,
    date: number,
    clientInformation?: ClientInformation,
    options?: AnalyticsWindowOptions
  ) {
    return this.instagramProvider.analytics(
      id,
      accessToken,
      date,
      { ...clientInformation, instanceUrl: this._graphHost(clientInformation, accessToken) },
      options
    );
  }

  async postAnalytics(
    integrationId: string,
    accessToken: string,
    postId: string,
    date: number,
    clientInformation?: ClientInformation
  ) {
    return this.instagramProvider.postAnalytics(
      integrationId,
      accessToken,
      postId,
      date,
      { ...clientInformation, instanceUrl: this._graphHost(clientInformation, accessToken) }
    );
  }

  async fetchComments(
    id: string,
    accessToken: string,
    postId: string,
    cursor: string | undefined,
    integration: Integration,
    clientInformation?: ClientInformation
  ) {
    return this.instagramProvider.fetchComments(
      id,
      accessToken,
      postId,
      cursor,
      integration,
      clientInformation,
      this._graphHost(clientInformation, accessToken)
    );
  }

  async createComment(
    id: string,
    accessToken: string,
    postId: string,
    message: string,
    integration: Integration,
    clientInformation?: ClientInformation
  ) {
    return this.instagramProvider.createComment(
      id,
      accessToken,
      postId,
      message,
      integration,
      clientInformation,
      this._graphHost(clientInformation, accessToken)
    );
  }

  async replyToComment(
    id: string,
    accessToken: string,
    postId: string,
    parentCommentId: string,
    message: string,
    integration: Integration,
    clientInformation?: ClientInformation
  ) {
    return this.instagramProvider.replyToComment(
      id,
      accessToken,
      postId,
      parentCommentId,
      message,
      integration,
      clientInformation,
      this._graphHost(clientInformation, accessToken)
    );
  }
}

// ---- provider-kernel module (relocated step 7.5.1) ----
import {
  ProviderModule as __ProviderModule,
  SocialProviderKernelAdapter as __Bridge,
  PROVIDER_CAPABILITIES as __CAPS,
} from '@postmill-ai/provider-kernel';

const __adapter = new InstagramStandaloneProvider();

export const instagramstandaloneSocialModule: __ProviderModule<any, any> = {
  metadata: providerMetadata,
  manifest: {
    domain: 'social',
    providerId: __adapter.identifier,
    version: 'v1',
    displayName: __adapter.name,
    status: 'active',
    credentialFields: [],
    capabilities: (__CAPS as any)[__adapter.identifier] || {},
  },
  create: (ctx) => new __Bridge(__adapter, ctx),
};
