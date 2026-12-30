import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import type { Organization, User } from '@prisma/client';
import type { Request, Response } from 'express';
import { TrackedLinksService } from '@postmill-ai/nestjs-libraries/growth/tracked-links.service';
import { GetOrgFromRequest } from '@postmill-ai/nestjs-libraries/user/org.from.request';
import { GetUserFromRequest } from '@postmill-ai/nestjs-libraries/user/user.from.request';
import { resolveClientIp } from '@postmill-ai/nestjs-libraries/utils/client-ip';
import { RequirePermission } from '@postmill-ai/backend/services/auth/rbac/require-permission.decorator';

/**
 * Encurtador rastreável próprio da Organicat.
 *
 * Registro (integrador, em `apps/backend/src/api/api.module.ts`):
 *   - `TrackedLinksController` vai no array `authenticatedController`
 *     (AuthMiddleware + CsrfMiddleware).
 *   - `TrackedLinkRedirectController` vai na lista pública `controllers`,
 *     FORA de `authenticatedController` (o redirect é público, sem login).
 *   - `TrackedLinksService` vai nos providers/exports do DatabaseModule
 *     (global), junto de CommerceService.
 *
 * RBAC: recurso `posts` (editor/member criam e editam, viewer só lê) — o
 * link nasce do post/canal. Sem `@CheckPolicies` de seção: encurtador é
 * recurso central de todos os planos; mutações ainda herdam o bloqueio
 * read-only de cobrança global.
 *
 * O `:id` não usa ParseCuidPipe: o schema mistura uuid()/cuid() e a
 * consulta é sempre escopada por organização (id estranho vira 404).
 *
 * Os DTOs moram neste arquivo para a entrega ficar contida; a validação
 * global (whitelist + forbidNonWhitelisted) rejeita campo não declarado.
 */

export class CreateTrackedLinkDto {
  @IsString() @MaxLength(2048) targetUrl!: string;
  @IsOptional() @IsString() @MaxLength(64) slug?: string;
  @IsOptional() @IsString() @MaxLength(200) title?: string;
  @IsOptional() @IsString() @MaxLength(100) brandId?: string;
  @IsOptional() @IsString() @MaxLength(100) postId?: string;
  @IsOptional() @IsString() @MaxLength(100) integrationId?: string;
  @IsOptional() @IsString() @MaxLength(80) channel?: string;
  @IsOptional() @IsString() @MaxLength(100) productId?: string;
  @IsOptional() @IsString() @MaxLength(100) templateId?: string;
  @IsOptional() @IsString() @MaxLength(80) variantKey?: string;
  @IsOptional() @IsString() @MaxLength(120) utmSource?: string;
  @IsOptional() @IsString() @MaxLength(120) utmMedium?: string;
  @IsOptional() @IsString() @MaxLength(120) utmCampaign?: string;
  @IsOptional() @IsString() @MaxLength(120) utmContent?: string;
  @IsOptional() @IsBoolean() enabled?: boolean;
  @IsOptional() @IsString() @MaxLength(40) expiresAt?: string | null;
  @IsOptional() @IsObject() data?: Record<string, unknown>;
}

export class UpdateTrackedLinkDto {
  @IsOptional() @IsString() @MaxLength(2048) targetUrl?: string;
  @IsOptional() @IsString() @MaxLength(64) slug?: string;
  @IsOptional() @IsString() @MaxLength(200) title?: string;
  @IsOptional() @IsString() @MaxLength(100) brandId?: string;
  @IsOptional() @IsString() @MaxLength(100) postId?: string;
  @IsOptional() @IsString() @MaxLength(100) integrationId?: string;
  @IsOptional() @IsString() @MaxLength(80) channel?: string;
  @IsOptional() @IsString() @MaxLength(100) productId?: string;
  @IsOptional() @IsString() @MaxLength(100) templateId?: string;
  @IsOptional() @IsString() @MaxLength(80) variantKey?: string;
  @IsOptional() @IsString() @MaxLength(120) utmSource?: string;
  @IsOptional() @IsString() @MaxLength(120) utmMedium?: string;
  @IsOptional() @IsString() @MaxLength(120) utmCampaign?: string;
  @IsOptional() @IsString() @MaxLength(120) utmContent?: string;
  @IsOptional() @IsBoolean() enabled?: boolean;
  @IsOptional() @IsString() @MaxLength(40) expiresAt?: string | null;
  @IsOptional() @IsObject() data?: Record<string, unknown>;
}

export class CreateTrackedLinkForPostDto {
  @IsString() @MaxLength(100) postId!: string;
  @IsString() @MaxLength(80) channel!: string;
  @IsString() @MaxLength(2048) targetUrl!: string;
  @IsOptional() @IsString() @MaxLength(100) integrationId?: string;
  @IsOptional() @IsString() @MaxLength(200) title?: string;
  @IsOptional() @IsString() @MaxLength(100) brandId?: string;
  @IsOptional() @IsString() @MaxLength(100) productId?: string;
  @IsOptional() @IsString() @MaxLength(100) templateId?: string;
  @IsOptional() @IsString() @MaxLength(80) variantKey?: string;
  @IsOptional() @IsString() @MaxLength(120) utmCampaign?: string;
}

export class ListTrackedLinksQueryDto {
  @IsOptional() @IsString() @MaxLength(120) search?: string;
  @IsOptional() @IsString() @MaxLength(80) channel?: string;
  @IsOptional() @IsString() @MaxLength(100) brandId?: string;
  @IsOptional() @IsString() @MaxLength(100) postId?: string;
  @IsOptional() @IsIn(['true', 'false']) enabled?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
  @IsOptional() @IsIn(['recent', 'clicks', 'oldest']) sort?: 'recent' | 'clicks' | 'oldest';
}

export class TrackedLinkStatsQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(365) days?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}

export class TrackedLinkAutoSettingDto {
  @IsBoolean() trackedLinkAuto!: boolean;
}

@ApiTags('Links rastreáveis')
@Controller('/tracked-links')
export class TrackedLinksController {
  constructor(private readonly trackedLinks: TrackedLinksService) {}

  @Get('/')
  @RequirePermission('posts', 'read')
  @Header('Cache-Control', 'private, no-store')
  list(
    @GetOrgFromRequest() org: Organization,
    @Query() query: ListTrackedLinksQueryDto
  ) {
    return this.trackedLinks.list(org.id, {
      search: query.search,
      channel: query.channel,
      brandId: query.brandId,
      postId: query.postId,
      enabled:
        query.enabled === undefined ? undefined : query.enabled === 'true',
      page: query.page,
      pageSize: query.pageSize,
      sort: query.sort,
    });
  }

  // Toggle da organização: "Link rastreável automático" (default ligado).
  // Antes de `/:id` para "settings" não ser tratado como id.
  @Get('/settings/auto')
  @RequirePermission('posts', 'read')
  @Header('Cache-Control', 'private, no-store')
  getAutoSetting(@GetOrgFromRequest() org: Organization) {
    return this.trackedLinks.getAutoSetting(org.id);
  }

  @Put('/settings/auto')
  @RequirePermission('organization', 'update')
  setAutoSetting(
    @GetOrgFromRequest() org: Organization,
    @Body() body: TrackedLinkAutoSettingDto
  ) {
    return this.trackedLinks.setAutoSetting(org.id, body.trackedLinkAuto);
  }

  // Antes de `/:id` para "stats" não ser tratado como id. Cache privado
  // curto: dashboard pode reusar por 30s sem mostrar dado de outra org.
  @Get('/stats')
  @RequirePermission('posts', 'read')
  @Header('Cache-Control', 'private, max-age=30, stale-while-revalidate=60')
  stats(
    @GetOrgFromRequest() org: Organization,
    @Query() query: TrackedLinkStatsQueryDto
  ) {
    return this.trackedLinks.stats(org.id, {
      days: query.days,
      page: query.page,
      pageSize: query.pageSize,
    });
  }

  @Post('/')
  @Throttle({ default: { limit: 120, ttl: 60000 } })
  @RequirePermission('posts', 'create')
  create(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Body() body: CreateTrackedLinkDto
  ) {
    return this.trackedLinks.create(org.id, user.id, body);
  }

  /** Link automático post x canal (idempotente) — usado pelo compositor. */
  @Post('/for-post')
  @Throttle({ default: { limit: 240, ttl: 60000 } })
  @RequirePermission('posts', 'create')
  createForPost(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Body() body: CreateTrackedLinkForPostDto
  ) {
    return this.trackedLinks.createForPost(org.id, {
      ...body,
      createdById: user.id,
    });
  }

  @Get('/:id')
  @RequirePermission('posts', 'read')
  @Header('Cache-Control', 'private, no-store')
  get(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string
  ) {
    return this.trackedLinks.get(org.id, id);
  }

  @Get('/:id/stats')
  @RequirePermission('posts', 'read')
  @Header('Cache-Control', 'private, max-age=30, stale-while-revalidate=60')
  statsForLink(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Query() query: TrackedLinkStatsQueryDto
  ) {
    return this.trackedLinks.stats(org.id, {
      days: query.days,
      linkId: id,
      page: query.page,
      pageSize: query.pageSize,
    });
  }

  @Put('/:id')
  @RequirePermission('posts', 'update')
  update(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Body() body: UpdateTrackedLinkDto
  ) {
    return this.trackedLinks.update(org.id, id, body);
  }

  @Post('/:id/enable')
  @RequirePermission('posts', 'update')
  enable(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string
  ) {
    return this.trackedLinks.setEnabled(org.id, id, true);
  }

  // Desativar é ação de segurança (mata um link vazado): sem gate de plano,
  // só RBAC — mesmo padrão de revoke de portal-link no commerce.
  @Post('/:id/disable')
  @RequirePermission('posts', 'update')
  disable(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string
  ) {
    return this.trackedLinks.setEnabled(org.id, id, false);
  }

  @Delete('/:id')
  @RequirePermission('posts', 'delete')
  remove(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string
  ) {
    return this.trackedLinks.remove(org.id, id);
  }
}

/**
 * Redirect público `GET /l/:slug` — SEM autenticação.
 * Registrar fora de `authenticatedController` (ver cabeçalho do arquivo).
 * 302 (nunca 301) para o destino poder mudar e cada clique ser contado;
 * `no-store` para navegador/proxy não pular a contagem.
 */
@ApiTags('Links rastreáveis (público)')
@Controller('/l')
export class TrackedLinkRedirectController {
  constructor(private readonly trackedLinks: TrackedLinksService) {}

  @Get('/:slug')
  @Throttle({ default: { limit: 600, ttl: 60000 } })
  async redirect(
    @Param('slug') slug: string,
    @Req() req: Request,
    @Res() res: Response
  ) {
    const purpose = String(
      req.headers['sec-purpose'] || req.headers['purpose'] || ''
    ).toLowerCase();
    const result = await this.trackedLinks.resolveRedirect(slug, {
      ip: resolveClientIp(req.headers['x-forwarded-for'], req.ip || ''),
      userAgent: req.headers['user-agent'],
      referrer: (req.headers['referer'] || req.headers['referrer']) as string | undefined,
      country:
        (req.headers['cf-ipcountry'] as string) ||
        (req.headers['x-vercel-ip-country'] as string) ||
        (req.headers['x-country-code'] as string),
      prefetch: purpose.includes('prefetch') || purpose.includes('prerender'),
    });
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    if (result.status !== 'ok') {
      const error = this.trackedLinks.redirectException(result);
      const status = error.getStatus();
      if (status === 429) res.setHeader('Retry-After', '60');
      res.status(status).type('html').send(publicErrorPage(status, error.message));
      return;
    }
    res.redirect(302, result.location);
  }
}

/** Página mínima pt-BR para link desativado/expirado/inexistente. */
function publicErrorPage(status: number, message: string): string {
  const title =
    status === 404
      ? 'Link não encontrado'
      : status === 429
        ? 'Muitas requisições'
        : 'Link indisponível';
  const safe = message.replace(
    /[&<>"]/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string
  );
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${title} · Organicat</title></head><body style="font-family:system-ui,sans-serif;margin:0;display:grid;place-items:center;min-height:100vh;background:#f6f8f6;color:#17201a"><main style="max-width:420px;padding:32px;text-align:center"><h1 style="font-size:22px;margin:0 0 8px">${title}</h1><p style="margin:0;color:#5b6b5f">${safe}</p></main></body></html>`;
}
