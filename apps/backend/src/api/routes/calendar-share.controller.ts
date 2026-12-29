import { Body, Controller, Delete, Get, Header, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Organization } from '@prisma/client';
import { GetOrgFromRequest } from '@postmill-ai/nestjs-libraries/user/org.from.request';
import { CalendarShareService } from '@postmill-ai/nestjs-libraries/database/prisma/posts/calendar-share.service';
import {
  CalendarShareTargetDto,
  UpdateCalendarShareDto,
} from '@postmill-ai/nestjs-libraries/dtos/posts/calendar-share.dto';
import { CheckPolicies } from '@postmill-ai/backend/services/auth/permissions/permissions.ability';
import {
  AuthorizationActions,
  Sections,
} from '@postmill-ai/backend/services/auth/permissions/permission.exception.class';
import { RequirePermission } from '@postmill-ai/backend/services/auth/rbac/require-permission.decorator';

@ApiTags('Calendar sharing')
@Controller('/calendar-share')
export class CalendarShareController {
  constructor(private readonly _shareService: CalendarShareService) {}

  // Reading the link state and revoking it are never plan-gated (audit
  // 2026-12-28 docs D-02): after a downgrade or expiry the owner must still
  // be able to see and disable a public link already issued. Only creating
  // or renewing one (PUT below) requires the Agência+ entitlement. The
  // read-only suspension likewise exempts DELETE /calendar-share in
  // PoliciesGuard.
  @Get()
  @Header('Cache-Control', 'private, no-store')
  @RequirePermission('posts', 'update')
  getShare(@GetOrgFromRequest() org: Organization, @Query() query: CalendarShareTargetDto) {
    return this._shareService.getShare(org.id, query);
  }

  @Put()
  @Header('Cache-Control', 'private, no-store')
  @CheckPolicies([AuthorizationActions.Update, Sections.EXTERNAL_LINK])
  @RequirePermission('posts', 'update')
  saveShare(@GetOrgFromRequest() org: Organization, @Body() body: UpdateCalendarShareDto) {
    return this._shareService.saveShare(org.id, body);
  }

  @Delete()
  @Header('Cache-Control', 'private, no-store')
  @RequirePermission('posts', 'update')
  disableShare(@GetOrgFromRequest() org: Organization, @Query() query: CalendarShareTargetDto) {
    return this._shareService.disableShare(org.id, query);
  }
}
