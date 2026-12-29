import { Injectable, Logger, Optional, ServiceUnavailableException } from '@nestjs/common';
import { OrgMediaProviderSettingsRepository } from '@postmill-ai/nestjs-libraries/database/prisma/media-providers/org-media-provider-settings.repository';
import { OrgAiSettingsRepository } from '@postmill-ai/nestjs-libraries/database/prisma/ai-settings/org-ai-settings.repository';
import { EncryptionService } from '@postmill-ai/nestjs-libraries/encryption/encryption.service';
import { ProviderResolutionService } from '@postmill-ai/nestjs-libraries/providers/provider-resolution.service';
import { PrismaTransaction } from '@postmill-ai/nestjs-libraries/database/prisma/prisma.service';

// §11.4 auto-config live-link: OpenAI and MiniMax are both AI providers and media
// providers and share one API key. Configuring (or re-keying) either surface updates
// both rows — single credential source. The media row keeps its own storage binding
// (the upsert only touches credentials/enabled). Depends only on the two repositories,
// so the AI- and media-settings services can both inject it without a DI cycle.
const LINKED_PROVIDERS = new Set(['openai', 'minimax']);

// Intentional cross-domain credential-link service: mirrors API keys between the
// AI-settings and media-providers domains for providers that are both an LLM hub and
// a media generation surface. It lives in the media-providers folder because its
// primary consumer is OrgMediaProviderSettingsService, but it writes both AI and media
// config rows. No DI cycle is introduced — both owning services depend on this leaf.
@Injectable()
export class ProviderCredentialLinkService {
  private readonly _logger = new Logger(ProviderCredentialLinkService.name);

  constructor(
    private _mediaRepository: OrgMediaProviderSettingsRepository,
    private _aiRepository: OrgAiSettingsRepository,
    private _encryption: EncryptionService,
    private _resolution: ProviderResolutionService,
    // Optional + last: existing positional spec constructions stay valid;
    // production DI (DatabaseModule) provides it.
    @Optional() private _transaction?: PrismaTransaction,
  ) {}

  async revoke(orgId: string, identifier: string): Promise<void> {
    await this._aiRepository.revokeCredentials(orgId, identifier, true);
    this._resolution.invalidate('ai', identifier, orgId);
    this._resolution.invalidate('media', identifier, orgId);
  }

  isLinked(identifier: string): boolean {
    return LINKED_PROVIDERS.has(identifier);
  }

  // 1.4/1.2: resolve the pinned version for the mirror-target row the same way the
  // owning settings services do — the target row's stored version, else the latest
  // active version, else v1. Hardcoding v1 would split rows (mirror at v1, primary
  // at v2) the moment a linked provider ships v2. Computed from an already-fetched
  // row (a version-AGNOSTIC read — findUnique-by-v1 would miss a v2-pinned row).
  private _pinnedVersion(
    domain: 'ai' | 'media',
    identifier: string,
    existing: { version?: string | null } | null,
  ): string {
    return (
      existing?.version ??
      this._resolution.latestActiveVersion(domain, identifier) ??
      'v1'
    );
  }

  // AI provider configured/re-keyed → mirror credentials onto the media config.
  async syncFromAiProvider(
    orgId: string,
    identifier: string,
    credentials: Record<string, string>,
    tx?: any,
  ): Promise<void> {
    if (!this.isLinked(identifier)) return;
    try {
      const existing = await this._mediaRepository.findAnyByIdentifier(
        orgId,
        identifier,
        tx,
      );
      const version = this._pinnedVersion('media', identifier, existing);
      await this._mediaRepository.upsert(
        orgId,
        identifier,
        {
          // 1.1(c): preserve the existing mirror row's enabled flag — a re-key must
          // not silently re-enable a deliberately-disabled provider. Default to
          // enabled:true only when creating a brand-new mirror row.
          enabled: existing ? existing.enabled : true,
          credentials: this._encryption.encrypt(JSON.stringify(credentials)),
        },
        version,
        tx,
      );
    } catch (err) {
      if (tx) throw err; // encompassing tx rolls the primary back too
      this._logger.warn('Linked provider credential synchronization failed');
      throw new ServiceUnavailableException('Não foi possível sincronizar as credenciais. Tente salvar novamente.');
    }
  }

  // Media provider configured/re-keyed → mirror credentials onto the AI config.
  async syncFromMediaProvider(
    orgId: string,
    identifier: string,
    credentials: Record<string, string>,
    tx?: any,
  ): Promise<void> {
    if (!this.isLinked(identifier)) return;
    try {
      const existing = await this._aiRepository.findAnyByIdentifier(
        orgId,
        identifier,
        tx,
      );
      const version = this._pinnedVersion('ai', identifier, existing);
      await this._aiRepository.upsert(
        orgId,
        identifier,
        {
          // 1.1(c): preserve a disabled mirror row's state on re-key (create → true).
          enabled: existing ? existing.enabled : true,
          credentials: this._encryption.encrypt(JSON.stringify(credentials)),
        },
        version,
        tx,
      );
    } catch (err) {
      if (tx) throw err;
      this._logger.warn('Linked provider credential synchronization failed');
      throw new ServiceUnavailableException('Não foi possível sincronizar as credenciais. Tente salvar novamente.');
    }
  }

  /**
   * Audit auth A1: primary write + mirror in ONE transaction. Previously
   * the primary committed first and a mirror failure answered 503 with
   * the old key still enabled on the mirrored surface — exactly the
   * rotation the user was trying to complete. Without a transaction
   * handle (unit constructions) it degrades to the sequential path.
   */
  async saveFromAi<T>(
    orgId: string,
    identifier: string,
    credentials: Record<string, string>,
    writePrimary: (tx?: any) => Promise<T>,
  ): Promise<T> {
    if (!this.isLinked(identifier) || !this._transaction) {
      const result = await writePrimary(undefined);
      await this.syncFromAiProvider(orgId, identifier, credentials);
      return result;
    }
    try {
      return await this._transaction.model.$transaction(async (tx: any) => {
        const result = await writePrimary(tx);
        await this.syncFromAiProvider(orgId, identifier, credentials, tx);
        return result;
      });
    } catch {
      this._logger.warn('Linked provider credential synchronization failed');
      throw new ServiceUnavailableException('Não foi possível sincronizar as credenciais. Tente salvar novamente.');
    }
  }

  async saveFromMedia<T>(
    orgId: string,
    identifier: string,
    credentials: Record<string, string>,
    writePrimary: (tx?: any) => Promise<T>,
  ): Promise<T> {
    if (!this.isLinked(identifier) || !this._transaction) {
      const result = await writePrimary(undefined);
      await this.syncFromMediaProvider(orgId, identifier, credentials);
      return result;
    }
    try {
      return await this._transaction.model.$transaction(async (tx: any) => {
        const result = await writePrimary(tx);
        await this.syncFromMediaProvider(orgId, identifier, credentials, tx);
        return result;
      });
    } catch {
      this._logger.warn('Linked provider credential synchronization failed');
      throw new ServiceUnavailableException('Não foi possível sincronizar as credenciais. Tente salvar novamente.');
    }
  }

  /**
   * Audit auth A2: revoke + delete both surfaces (all versions) in one
   * transaction, idempotently. Previously revoke committed first and a
   * failing delete (missing pinned row, double delete) answered 500 with
   * credentials already destroyed and an empty row left on one surface.
   */
  async deleteLinked(orgId: string, identifier: string): Promise<void> {
    const run = async (tx?: any) => {
      await this._aiRepository.revokeCredentials(orgId, identifier, true, tx);
      await this._aiRepository.deleteAllVersions(orgId, identifier, tx);
      await this._mediaRepository.deleteAllVersions(orgId, identifier, tx);
    };
    if (this._transaction) {
      await this._transaction.model.$transaction((tx: any) => run(tx));
    } else {
      await run(undefined);
    }
    this._resolution.invalidate('ai', identifier, orgId);
    this._resolution.invalidate('media', identifier, orgId);
  }
}

export const isCredentialLinkedProvider = (identifier: string) => LINKED_PROVIDERS.has(identifier);
