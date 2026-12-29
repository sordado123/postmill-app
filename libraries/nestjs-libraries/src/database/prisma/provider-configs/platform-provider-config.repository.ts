import { PrismaRepository } from '@postmill-ai/nestjs-libraries/database/prisma/prisma.service';
import { Injectable } from '@nestjs/common';

export type PlatformConfigData = {
  name?: string;
  enabled?: boolean;
  clientId?: string | null;
  clientSecret?: string | null;
  additionalConfig?: string | null;
  version?: string;
  promotedFromOrgId?: string | null;
  updatedByUserId?: string | null;
};

@Injectable()
export class PlatformProviderConfigRepository {
  constructor(
    private _platformProviderConfig: PrismaRepository<'platformProviderConfiguration'>
  ) {}

  getAll() {
    return this._platformProviderConfig.model.platformProviderConfiguration.findMany({
      orderBy: [{ identifier: 'asc' }],
    });
  }

  getByIdentifier(identifier: string) {
    return this._platformProviderConfig.model.platformProviderConfiguration.findUnique({
      where: { identifier },
    });
  }

  upsert(identifier: string, data: PlatformConfigData & { name: string }) {
    return this._platformProviderConfig.model.platformProviderConfiguration.upsert({
      where: { identifier },
      create: {
        identifier,
        name: data.name,
        enabled: data.enabled ?? false,
        clientId: data.clientId ?? null,
        clientSecret: data.clientSecret ?? null,
        additionalConfig: data.additionalConfig ?? null,
        version: data.version ?? 'v1',
        promotedFromOrgId: data.promotedFromOrgId ?? null,
        updatedByUserId: data.updatedByUserId ?? null,
      },
      update: data,
    });
  }

  setEnabled(identifier: string, enabled: boolean, updatedByUserId?: string) {
    return this._platformProviderConfig.model.platformProviderConfiguration.update({
      where: { identifier },
      data: { enabled, updatedByUserId: updatedByUserId ?? null },
    });
  }
}
