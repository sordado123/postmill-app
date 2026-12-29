import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PlatformProviderConfigRepository } from './platform-provider-config.repository';
import { OrgProviderConfigRepository } from './org-provider-config.repository';
import { EncryptionService } from '@postmill-ai/nestjs-libraries/encryption/encryption.service';
import {
  isIdOnlyChannel,
  isTokenOnlyChannel,
} from '@postmill-ai/nestjs-libraries/integrations/channel-env-credentials';

// Platform-owned OAuth apps (SaaS one-click connect), stored encrypted in the
// DB and managed by the instance owner (super admin) — no .env secrets
// needed. Resolution for an unbound connect (IntegrationManager):
// platform DB config → platform env → org config (advanced/BYO). A channel
// explicitly bound to an org config keeps that config (BYO override).
//
// Secrets are write-only: list/masked views never carry clientId/clientSecret
// values, and "promote" copies the ENCRYPTED org values server-side without
// decrypting them.

export type PlatformClientInfo = {
  client_id: string;
  client_secret: string;
  instanceUrl: string;
  token?: string;
  configId?: string;
  version: string;
};

type Row = {
  id: string;
  identifier: string;
  name: string;
  enabled: boolean;
  clientId: string | null;
  clientSecret: string | null;
  additionalConfig: string | null;
  version: string;
  promotedFromOrgId: string | null;
  updatedAt: Date;
};

const CACHE_MS = 60_000;

@Injectable()
export class PlatformProviderConfigService {
  private readonly _logger = new Logger(PlatformProviderConfigService.name);
  private _cache: { rows: Row[]; at: number } | null = null;

  constructor(
    private _repository: PlatformProviderConfigRepository,
    private _orgRepository: OrgProviderConfigRepository,
    private _encryption: EncryptionService
  ) {}

  #invalidate() {
    this._cache = null;
  }

  async #rows(): Promise<Row[]> {
    if (this._cache && Date.now() - this._cache.at < CACHE_MS) {
      return this._cache.rows;
    }
    try {
      const rows = (await this._repository.getAll()) as Row[];
      this._cache = { rows, at: Date.now() };
      return rows;
    } catch (err) {
      // Table may not exist yet on a deployment that has not run the
      // migration — platform DB apps are opt-in, never break connect.
      this._logger.warn(
        `platform provider configs unavailable: ${(err as Error).message}`
      );
      return [];
    }
  }

  #isUsable(row: Row): boolean {
    if (!row.enabled) return false;
    if (isTokenOnlyChannel(row.identifier) || isIdOnlyChannel(row.identifier)) {
      return !!row.clientId;
    }
    return !!row.clientId && !!row.clientSecret;
  }

  async getEnabledIdentifiers(): Promise<string[]> {
    const ids = (await this.#rows())
      .filter((r) => this.#isUsable(r))
      .map((r) => r.identifier);
    if (ids.includes('facebook') && !ids.includes('instagram')) {
      ids.push('instagram');
    }
    return ids;
  }

  // instagram (via Page) runs on the same Meta app as facebook — same alias
  // as the env mapping (FACEBOOK_APP_ID serves both).
  #lookupIdentifier(identifier: string): string {
    return identifier === 'instagram' ? 'facebook' : identifier;
  }

  async isEnabled(identifier: string): Promise<boolean> {
    const row = (await this.#rows()).find(
      (r) => r.identifier === this.#lookupIdentifier(identifier)
    );
    return !!row && this.#isUsable(row);
  }

  // INTERNAL USE ONLY — decrypted platform credentials for connect/publish.
  async getClientInfo(
    identifier: string
  ): Promise<PlatformClientInfo | undefined> {
    const row = (await this.#rows()).find(
      (r) => r.identifier === this.#lookupIdentifier(identifier)
    );
    if (!row || !this.#isUsable(row)) return undefined;
    let token: string | undefined;
    let configId: string | undefined;
    if (row.additionalConfig) {
      try {
        const parsed = JSON.parse(
          this._encryption.decrypt(row.additionalConfig)
        );
        if (parsed?.botToken) token = parsed.botToken;
        if (parsed?.configId) configId = parsed.configId;
      } catch {
        /* tolerate unparseable additionalConfig */
      }
    }
    return {
      client_id: row.clientId ? this._encryption.decrypt(row.clientId) : '',
      client_secret: row.clientSecret
        ? this._encryption.decrypt(row.clientSecret)
        : '',
      instanceUrl: '',
      ...(token ? { token } : {}),
      ...(configId ? { configId } : {}),
      version: row.version ?? 'v1',
    };
  }

  // Masked admin view — presence flags only, never credential values.
  async listMasked(orgId?: string) {
    const rows = await this.#rows();
    const byIdentifier = new Map(rows.map((r) => [r.identifier, r]));
    // Identifiers the admin can promote from their own org config.
    const promotable = new Set<string>();
    if (orgId) {
      const orgConfigs = await this._orgRepository.getByOrg(orgId);
      for (const c of orgConfigs) {
        if (c.clientId && (c.clientSecret || isTokenOnlyChannel(c.identifier) || isIdOnlyChannel(c.identifier))) {
          promotable.add(c.identifier);
        }
      }
    }
    const identifiers = new Set([
      ...byIdentifier.keys(),
      ...promotable,
      'facebook',
      'instagram',
      'instagram-standalone',
    ]);
    return [...identifiers].sort().map((identifier) => {
      const row = byIdentifier.get(identifier);
      return {
        identifier,
        name: row?.name ?? identifier,
        configured: !!row && !!row.clientId,
        enabled: !!row && this.#isUsable(row),
        promotable: promotable.has(identifier),
        promotedFromOrgId: row?.promotedFromOrgId ?? null,
        version: row?.version ?? 'v1',
        updatedAt: row?.updatedAt ?? null,
      };
    });
  }

  // Copy the admin org's encrypted credentials into the platform row.
  // Encrypted values move verbatim — no decryption, nothing returned.
  async promoteFromOrg(orgId: string, identifier: string, userId?: string) {
    const orgConfig = await this._orgRepository.getByIdentifier(
      orgId,
      identifier
    );
    if (!orgConfig?.clientId) {
      throw new NotFoundException(
        `No saved ${identifier} app in your organization to promote.`
      );
    }
    if (
      !orgConfig.clientSecret &&
      !isTokenOnlyChannel(identifier) &&
      !isIdOnlyChannel(identifier)
    ) {
      throw new BadRequestException(
        `Your saved ${identifier} app has no client secret.`
      );
    }
    const row = await this._repository.upsert(identifier, {
      name: orgConfig.name || identifier,
      enabled: true,
      clientId: orgConfig.clientId,
      clientSecret: orgConfig.clientSecret,
      additionalConfig: orgConfig.additionalConfig,
      version: orgConfig.version ?? 'v1',
      promotedFromOrgId: orgId,
      updatedByUserId: userId ?? null,
    });
    this.#invalidate();
    this._logger.log(
      `platform-app.promote provider=${identifier} org=${orgId} user=${userId || 'n/a'}`
    );
    return {
      identifier: row.identifier,
      configured: true,
      enabled: row.enabled,
    };
  }

  // Manual entry (operator pastes app keys once in admin UI; encrypted here,
  // never returned). Empty secret keeps the stored one.
  async upsertManual(
    identifier: string,
    data: {
      name?: string;
      clientId?: string;
      clientSecret?: string;
      configId?: string;
      enabled?: boolean;
    },
    userId?: string
  ) {
    const existing = await this._repository.getByIdentifier(identifier);
    const clientId = data.clientId?.trim()
      ? this._encryption.encrypt(data.clientId.trim())
      : existing?.clientId;
    const clientSecret = data.clientSecret?.trim()
      ? this._encryption.encrypt(data.clientSecret.trim())
      : existing?.clientSecret;
    if (!clientId) {
      throw new BadRequestException('clientId is required.');
    }
    if (
      !clientSecret &&
      !isTokenOnlyChannel(identifier) &&
      !isIdOnlyChannel(identifier)
    ) {
      throw new BadRequestException('clientSecret is required.');
    }
    let additionalConfig = existing?.additionalConfig ?? null;
    if (data.configId !== undefined) {
      let parsed: Record<string, unknown> = {};
      if (additionalConfig) {
        try {
          parsed = JSON.parse(this._encryption.decrypt(additionalConfig));
        } catch {
          parsed = {};
        }
      }
      if (data.configId.trim()) parsed.configId = data.configId.trim();
      else delete parsed.configId;
      additionalConfig = this._encryption.encrypt(JSON.stringify(parsed));
    }
    const row = await this._repository.upsert(identifier, {
      name: data.name?.trim() || existing?.name || identifier,
      enabled: data.enabled ?? existing?.enabled ?? true,
      clientId,
      clientSecret: clientSecret ?? null,
      additionalConfig,
      version: existing?.version ?? 'v1',
      promotedFromOrgId: existing?.promotedFromOrgId ?? null,
      updatedByUserId: userId ?? null,
    });
    this.#invalidate();
    this._logger.log(
      `platform-app.upsert provider=${identifier} user=${userId || 'n/a'}`
    );
    return { identifier: row.identifier, configured: true, enabled: row.enabled };
  }

  async setEnabled(identifier: string, enabled: boolean, userId?: string) {
    const existing = await this._repository.getByIdentifier(identifier);
    if (!existing) {
      throw new NotFoundException(`No platform app for ${identifier}.`);
    }
    const row = await this._repository.setEnabled(identifier, enabled, userId);
    this.#invalidate();
    this._logger.log(
      `platform-app.${enabled ? 'enable' : 'disable'} provider=${identifier} user=${userId || 'n/a'}`
    );
    return { identifier: row.identifier, configured: !!row.clientId, enabled: row.enabled };
  }
}
