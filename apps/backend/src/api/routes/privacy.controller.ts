import { Body, Controller, ForbiddenException, Get, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Organization, User } from '@prisma/client';
import type { Request } from 'express';
import { PrivacyService } from '@postmill-ai/nestjs-libraries/privacy/privacy.service';
import {
  ConsentRecordDto, ErasureRequestDto, TombstoneReapplyDto,
} from '@postmill-ai/nestjs-libraries/dtos/privacy/privacy.dto';
import { GetOrgFromRequest } from '@postmill-ai/nestjs-libraries/user/org.from.request';
import { GetActorFromRequest, GetUserFromRequest } from '@postmill-ai/nestjs-libraries/user/user.from.request';

// F9-03 privacy. Self-service rights are intentionally NOT RBAC/billing
// gated: consent, export (existing /user/me/export) and erasure must stay
// available to read-only/expired organizations. Identity and scope are
// verified in PrivacyService; impersonation is refused there.
@ApiTags('Privacy')
@Controller('/privacy')
export class PrivacyController {
  constructor(private _privacy: PrivacyService) {}

  @Get('/consents')
  consents(@GetUserFromRequest() user: User) {
    return this._privacy.consents(user.id);
  }

  @Post('/consents')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  recordConsent(
    @GetUserFromRequest() user: User,
    @GetOrgFromRequest() org: Organization,
    @Body() body: ConsentRecordDto,
    @Req() req: Request
  ) {
    return this._privacy.recordConsent({
      userId: user.id,
      organizationId: org?.id ?? null,
      purpose: body.purpose,
      status: body.status,
      source: body.source,
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Get('/erasure-plan')
  erasurePlan(@Query('scope') scope?: string) {
    return this._privacy.erasurePlan(scope === 'ORGANIZACAO' ? 'ORGANIZACAO' : 'CONTA');
  }

  @Post('/erasure')
  @Throttle({ default: { limit: 3, ttl: 60000 } })
  requestErasure(
    @GetActorFromRequest() actor: User,
    @GetUserFromRequest() user: User,
    @GetOrgFromRequest() org: Organization,
    @Body() body: ErasureRequestDto,
    @Req() req: Request & { requestId?: string }
  ) {
    return this._privacy.requestErasure({
      actorId: user.id,
      organizationId: org?.id,
      scope: body.scope,
      confirmation: body.confirmation,
      password: body.password,
      emailConfirmation: body.emailConfirmation,
      impersonating: actor.id !== user.id,
      correlationId: req.requestId,
    });
  }

  // Operator-only: the tombstone list (hashes, no personal data) is exported
  // and kept outside backups, then reapplied after a restore.
  @Get('/tombstones')
  exportTombstones(@GetUserFromRequest() user: User) {
    if (!user.isSuperAdmin) throw new ForbiddenException('Apenas o operador da plataforma.');
    return this._privacy.exportTombstones();
  }

  @Post('/tombstones/reapply')
  @Throttle({ default: { limit: 3, ttl: 60000 } })
  reapplyTombstones(
    @GetUserFromRequest() user: User,
    @Body() body: TombstoneReapplyDto,
    @Req() req: Request & { requestId?: string }
  ) {
    if (!user.isSuperAdmin) throw new ForbiddenException('Apenas o operador da plataforma.');
    return this._privacy.reapplyTombstones(
      body.tombstones.map((t) => ({
        subjectType: t.subjectType,
        subjectHash: t.subjectHash,
        deletedAt: t.deletedAt || new Date().toISOString(),
      })),
      req.requestId
    );
  }
}
