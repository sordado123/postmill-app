import { Body, Controller, Get, Param, Post, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Organization, User } from '@prisma/client';
import { PilotService } from '@postmill-ai/nestjs-libraries/pilot/pilot.service';
import { PilotLearningService } from '@postmill-ai/nestjs-libraries/pilot/pilot.learning';
import { PilotAbandonDto, PilotAttestDto, PilotEditDto, PilotEnableDto, PilotLearningDto, PilotPolicyDto, PilotQueueDto, PilotReconcileDto, PilotResumeDto, PilotValueDto } from '@postmill-ai/nestjs-libraries/dtos/pilot/pilot.dto';
import { GetOrgFromRequest } from '@postmill-ai/nestjs-libraries/user/org.from.request';
import { GetUserFromRequest } from '@postmill-ai/nestjs-libraries/user/user.from.request';
import { ParseCuidPipe } from '@postmill-ai/nestjs-libraries/pipes/parse-cuid.pipe';
import { RequirePermission } from '@postmill-ai/backend/services/auth/rbac/require-permission.decorator';
import { CheckPolicies } from '@postmill-ai/backend/services/auth/permissions/permissions.ability';
import { AuthorizationActions as A, Sections as S } from '@postmill-ai/backend/services/auth/permissions/permission.exception.class';
@ApiTags('Autopilot')
@Controller('/pilot/brands/:brandId')
// F7 gate (Profissional+): mutations carry PILOT, except safety/financial
// actions that must survive a downgrade — pause, abandon, reconcile, and
// enable (its disable path; enabling is held server-side in PilotService.gate
// when the plan lacks pilot). Workspace read stays open.
@CheckPolicies([A.Read, S.BRANDS])
export class PilotController {
  constructor(private pilot: PilotService, private learning: PilotLearningService) {}
  @Get('/') @RequirePermission('brands', 'read')
  workspace(@GetOrgFromRequest() org: Organization, @GetUserFromRequest() user: User, @Param('brandId', ParseCuidPipe) brand: string) { return this.pilot.workspace(org.id, brand, user.id); }
  @Put('/policies') @CheckPolicies([A.Update, S.BRANDS], [A.Update, S.PILOT]) @RequirePermission('brands', 'update')
  policy(@GetOrgFromRequest() org: Organization, @GetUserFromRequest() user: User, @Param('brandId', ParseCuidPipe) brand: string, @Body() body: PilotPolicyDto) { return this.pilot.policy(org.id, brand, body.scope, body.revision, body.data, user.id); }
  @Post('/operations') @CheckPolicies([A.Update, S.BRANDS], [A.Update, S.PILOT]) @RequirePermission('brands', 'update')
  create(@GetOrgFromRequest() org: Organization, @GetUserFromRequest() user: User, @Param('brandId', ParseCuidPipe) brand: string, @Body() body: PilotValueDto) { return this.pilot.save(org.id, brand, body.data, user.id); }
  @Put('/operations/:id') @CheckPolicies([A.Update, S.BRANDS], [A.Update, S.PILOT]) @RequirePermission('brands', 'update')
  update(@GetOrgFromRequest() org: Organization, @GetUserFromRequest() user: User, @Param('brandId', ParseCuidPipe) brand: string, @Param('id', ParseCuidPipe) id: string, @Body() body: PilotEditDto) { return this.pilot.save(org.id, brand, body.data, user.id, id, body.revision); }
  @Post('/operations/:id/simulate') @CheckPolicies([A.Update, S.BRANDS], [A.Update, S.PILOT]) @RequirePermission('brands', 'update')
  simulate(@GetOrgFromRequest() org: Organization, @GetUserFromRequest() user: User, @Param('brandId', ParseCuidPipe) brand: string, @Param('id', ParseCuidPipe) id: string) { return this.pilot.simulate(org.id, brand, id, user.id); }
  @Post('/operations/:id/enable') @CheckPolicies([A.Update, S.BRANDS]) @RequirePermission('brands', 'update')
  enable(@GetOrgFromRequest() org: Organization, @GetUserFromRequest() user: User, @Param('brandId', ParseCuidPipe) brand: string, @Param('id', ParseCuidPipe) id: string, @Body() body: PilotEnableDto) { return this.pilot.enable(org.id, brand, id, body.revision, body.fingerprint, body.enabled, user.id); }
  @Post('/operations/:id/queue') @CheckPolicies([A.Update, S.BRANDS], [A.Update, S.PILOT]) @RequirePermission('brands', 'update')
  queue(@GetOrgFromRequest() org: Organization, @GetUserFromRequest() user: User, @Param('brandId', ParseCuidPipe) brand: string, @Param('id', ParseCuidPipe) id: string, @Body() body: PilotQueueDto) { return this.pilot.queue(org.id, brand, id, user.id, body.origin, body.projectIds); }
  @Post('/runs/:id/pause') @CheckPolicies([A.Update, S.BRANDS]) @RequirePermission('brands', 'update')
  pause(@GetOrgFromRequest() org: Organization, @GetUserFromRequest() user: User, @Param('brandId', ParseCuidPipe) brand: string, @Param('id', ParseCuidPipe) id: string) { return this.pilot.pauseRun(org.id, brand, id, user.id); }
  @Post('/runs/:id/advance') @CheckPolicies([A.Update, S.BRANDS], [A.Update, S.PILOT], [A.Create, S.MEDIA]) @RequirePermission('brands', 'update')
  advance(@GetOrgFromRequest() org: Organization, @GetUserFromRequest() user: User, @Param('brandId', ParseCuidPipe) brand: string, @Param('id', ParseCuidPipe) id: string) { return this.pilot.manualAdvance(org.id, brand, id, user.id); }
  @Post('/runs/:id/approve') @CheckPolicies([A.Update, S.BRANDS], [A.Update, S.PILOT]) @RequirePermission('brands', 'update')
  approve(@GetOrgFromRequest() org: Organization, @GetUserFromRequest() user: User, @Param('brandId', ParseCuidPipe) brand: string, @Param('id', ParseCuidPipe) id: string, @Body() body: PilotAttestDto) { return this.pilot.attest(org.id, brand, id, body.fingerprint, body.note, user.id); }
  @Post('/runs/:id/abandon') @CheckPolicies([A.Update, S.BRANDS]) @RequirePermission('brands', 'update')
  abandon(@GetOrgFromRequest() org: Organization, @GetUserFromRequest() user: User, @Param('brandId', ParseCuidPipe) brand: string, @Param('id', ParseCuidPipe) id: string, @Body() body: PilotAbandonDto) { return this.pilot.abandonRun(org.id, brand, id, body.note, user.id); }
  @Post('/runs/:id/resume') @CheckPolicies([A.Update, S.BRANDS], [A.Update, S.PILOT]) @RequirePermission('brands', 'update')
  resume(@GetOrgFromRequest() org: Organization, @GetUserFromRequest() user: User, @Param('brandId', ParseCuidPipe) brand: string, @Param('id', ParseCuidPipe) id: string, @Body() body: PilotResumeDto) { return this.pilot.resume(org.id, brand, id, body.scheduledAt, user.id); }
  @Post('/spends/:id/reconcile') @CheckPolicies([A.Update, S.BRANDS]) @RequirePermission('brands', 'update')
  reconcile(@GetOrgFromRequest() org: Organization, @GetUserFromRequest() user: User, @Param('brandId', ParseCuidPipe) brand: string, @Param('id', ParseCuidPipe) id: string, @Body() body: PilotReconcileDto) { return this.pilot.reconcile(org.id, brand, id, body.cents, body.receipt, body.note, user.id, body.notCharged); }
  @Post('/runs/:id/learning') @CheckPolicies([A.Update, S.BRANDS], [A.Update, S.PILOT]) @RequirePermission('brands', 'update')
  learn(@GetOrgFromRequest() org: Organization, @GetUserFromRequest() user: User, @Param('brandId', ParseCuidPipe) brand: string, @Param('id', ParseCuidPipe) id: string, @Body() body: PilotLearningDto) { return this.learning.apply(org.id, brand, id, body.window, body.revert, user.id); }
}
