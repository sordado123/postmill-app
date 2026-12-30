import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  RawBodyRequest,
  Req,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import type { Organization } from '@prisma/client';
import type { Request, Response } from 'express';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { AutomationsService } from '@postmill-ai/nestjs-libraries/growth/automations.service';
import { GetOrgFromRequest } from '@postmill-ai/nestjs-libraries/user/org.from.request';
import { ParseCuidPipe } from '@postmill-ai/nestjs-libraries/pipes/parse-cuid.pipe';
import { RequirePermission } from '@postmill-ai/backend/services/auth/rbac/require-permission.decorator';
import { CheckPolicies } from '@postmill-ai/backend/services/auth/permissions/permissions.ability';
import {
  AuthorizationActions as A,
  Sections as S,
} from '@postmill-ai/backend/services/auth/permissions/permission.exception.class';

/**
 * Automações estilo ManyChat (Instagram/Facebook).
 *
 * INTEGRAÇÃO (api.module.ts, feita pelo integrador):
 * - AutomationsController entra em `authenticatedController`
 *   (AuthMiddleware + CsrfMiddleware) e na lista de controllers.
 * - MetaAutomationsWebhookController entra SÓ na lista de controllers
 *   (público; a Meta não manda cookie — a segurança é o verify token no GET
 *   e a assinatura X-Hub-Signature-256 no POST).
 * - AutomationsService entra nos providers (database.module.ts), ao lado de
 *   CommerceService/CommerceAutomationService.
 */

// DTOs declaram todos os campos aceitos: o pipe global rejeita campo
// desconhecido (whitelist + forbidNonWhitelisted). A validação fina dos
// nós/edges é do serviço (zod), aqui só o formato externo.
export class AutomationFlowDto {
  @IsString() @MaxLength(120) name!: string;
  @IsIn(['INSTAGRAM', 'FACEBOOK']) channel!: string;
  @IsIn(['COMMENT_KEYWORD', 'DM_KEYWORD', 'WELCOME']) triggerType!: string;
  @IsOptional() @IsArray() @ArrayMaxSize(50) keywords?: string[];
  @IsOptional() @IsString() @MaxLength(80) brandId?: string | null;
  @IsOptional() @IsString() @MaxLength(80) integrationId?: string | null;
  @IsOptional() @IsString() @MaxLength(80) productId?: string | null;
  @IsOptional() @IsString() @MaxLength(80) trackedLinkId?: string | null;
  @IsOptional() @IsBoolean() enabled?: boolean;
  @IsOptional() @IsArray() @ArrayMaxSize(60) nodes?: unknown[];
  @IsOptional() @IsArray() @ArrayMaxSize(120) edges?: unknown[];
  @IsOptional() @IsObject() data?: Record<string, unknown>;
}

export class AutomationSimulateDto {
  @IsOptional() @IsString() @MaxLength(4000) text?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(20) replies?: string[];
  @IsOptional() @IsString() @MaxLength(80) username?: string;
}

@ApiTags('Automações')
@Controller('/automations')
@CheckPolicies([A.Read, S.BRANDS])
export class AutomationsController {
  constructor(private automations: AutomationsService) {}

  @Get('/')
  @RequirePermission('brands', 'read')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Lista as automações da organização' })
  list(@GetOrgFromRequest() org: Organization) {
    return this.automations.listFlows(org.id);
  }

  @Get('/stats')
  @RequirePermission('brands', 'read')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Estatísticas das automações e estado do webhook' })
  stats(@GetOrgFromRequest() org: Organization) {
    return this.automations.stats(org.id);
  }

  @Get('/runs')
  @RequirePermission('brands', 'read')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Execuções recentes (opcional: ?flowId=)' })
  runs(
    @GetOrgFromRequest() org: Organization,
    @Query('flowId') flowId?: string,
  ) {
    return this.automations.listRuns(org.id, flowId || undefined);
  }

  @Get('/:id')
  @RequirePermission('brands', 'read')
  @Header('Cache-Control', 'private, no-store')
  get(
    @GetOrgFromRequest() org: Organization,
    @Param('id', ParseCuidPipe) id: string,
  ) {
    return this.automations.getFlow(org.id, id);
  }

  @Post('/')
  @CheckPolicies([A.Update, S.BRANDS])
  @RequirePermission('brands', 'update')
  @ApiOperation({ summary: 'Cria uma automação (nasce desligada se enabled=false)' })
  create(
    @GetOrgFromRequest() org: Organization,
    @Body() body: AutomationFlowDto,
  ) {
    return this.automations.createFlow(org.id, body);
  }

  @Put('/:id')
  @CheckPolicies([A.Update, S.BRANDS])
  @RequirePermission('brands', 'update')
  update(
    @GetOrgFromRequest() org: Organization,
    @Param('id', ParseCuidPipe) id: string,
    @Body() body: AutomationFlowDto,
  ) {
    return this.automations.updateFlow(org.id, id, body);
  }

  @Delete('/:id')
  @CheckPolicies([A.Update, S.BRANDS])
  @RequirePermission('brands', 'update')
  remove(
    @GetOrgFromRequest() org: Organization,
    @Param('id', ParseCuidPipe) id: string,
  ) {
    return this.automations.deleteFlow(org.id, id);
  }

  @Post('/:id/simulate')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @CheckPolicies([A.Read, S.BRANDS])
  @RequirePermission('brands', 'read')
  @ApiOperation({
    summary: 'Simula o fluxo (dry-run: não envia DM nem grava lead)',
  })
  simulate(
    @GetOrgFromRequest() org: Organization,
    @Param('id', ParseCuidPipe) id: string,
    @Body() body: AutomationSimulateDto,
  ) {
    return this.automations.simulate(org.id, id, body);
  }
}

/**
 * Webhook público da Meta. GET = verificação (hub.challenge), POST = eventos
 * assinados. Responde 200 rápido; o processamento é síncrono mas limitado
 * (poucos eventos por entrega) e cada evento é isolado em try/catch no
 * serviço, então um evento ruim não derruba o lote nem gera retry em massa.
 */
@ApiTags('Automações')
@Controller('/webhooks/meta/automations')
export class MetaAutomationsWebhookController {
  constructor(private automations: AutomationsService) {}

  @Get('/')
  @SkipThrottle()
  verify(@Query() query: Record<string, unknown>, @Res() res: Response) {
    const challenge = this.automations.verifyWebhookChallenge(query);
    if (challenge === null) {
      return res.status(403).send('Forbidden');
    }
    return res.status(200).send(challenge);
  }

  @Post('/')
  @SkipThrottle()
  @HttpCode(200)
  async handle(@Req() req: RawBodyRequest<Request>) {
    const rawBody = req.rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}));
    const signature = req.headers['x-hub-signature-256'] as
      | string
      | undefined;
    if (!this.automations.verifySignature(rawBody, signature)) {
      throw new ForbiddenException('Assinatura do webhook inválida.');
    }
    const payload =
      req.body && typeof req.body === 'object'
        ? req.body
        : JSON.parse(rawBody.toString('utf8') || '{}');
    return this.automations.handleMetaWebhook(payload);
  }
}
