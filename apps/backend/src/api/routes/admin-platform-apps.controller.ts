import {
  Body,
  Controller,
  Get,
  HttpException,
  Param,
  Patch,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';
import { GetUserFromRequest } from '@postmill-ai/nestjs-libraries/user/user.from.request';
import { GetOrgFromRequest } from '@postmill-ai/nestjs-libraries/user/org.from.request';
import { Organization, User } from '@prisma/client';
import { OrgRbacGuard } from '@postmill-ai/backend/services/auth/rbac/org-rbac.guard';
import { SuperAdminGuard } from '@postmill-ai/backend/services/auth/rbac/super-admin.guard';
import { PlatformProviderConfigService } from '@postmill-ai/nestjs-libraries/database/prisma/provider-configs/platform-provider-config.service';

export class PlatformAppBodyDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2048)
  clientId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4096)
  clientSecret?: string;

  // Meta Facebook Login for Business configuration id (facebook/instagram).
  @IsOptional()
  @IsString()
  @MaxLength(100)
  configId?: string;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class PlatformAppEnabledDto {
  @IsBoolean()
  enabled: boolean;
}

// Platform-owned OAuth apps (SaaS one-click connect). Instance owner only
// (SuperAdminGuard + explicit isSuperAdmin check, defense in depth — same
// pattern as AdminDefaultsController). Secrets are write-only: responses
// carry presence flags, never credential values.
@ApiTags('Admin Platform Apps')
@Controller('/admin/platform-apps')
@UseGuards(SuperAdminGuard, OrgRbacGuard)
export class AdminPlatformAppsController {
  constructor(private _platformApps: PlatformProviderConfigService) {}

  #assertSuperAdmin(user: User) {
    if (!user.isSuperAdmin) {
      throw new HttpException('Unauthorized', 403);
    }
  }

  @Get('/')
  async list(
    @GetUserFromRequest() user: User,
    @GetOrgFromRequest() org: Organization
  ) {
    this.#assertSuperAdmin(user);
    return this._platformApps.listMasked(org.id);
  }

  // Copy this org's saved (encrypted) app credentials into the platform row,
  // server-side. One click after saving the app in Settings → Channels.
  @Post('/:identifier/promote')
  async promote(
    @GetUserFromRequest() user: User,
    @GetOrgFromRequest() org: Organization,
    @Param('identifier') identifier: string
  ) {
    this.#assertSuperAdmin(user);
    return this._platformApps.promoteFromOrg(org.id, identifier, user.id);
  }

  @Put('/:identifier')
  async upsert(
    @GetUserFromRequest() user: User,
    @Param('identifier') identifier: string,
    @Body() body: PlatformAppBodyDto
  ) {
    this.#assertSuperAdmin(user);
    return this._platformApps.upsertManual(identifier, body, user.id);
  }

  @Patch('/:identifier')
  async setEnabled(
    @GetUserFromRequest() user: User,
    @Param('identifier') identifier: string,
    @Body() body: PlatformAppEnabledDto
  ) {
    this.#assertSuperAdmin(user);
    return this._platformApps.setEnabled(identifier, body.enabled, user.id);
  }
}
