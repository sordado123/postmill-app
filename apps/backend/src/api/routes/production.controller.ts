import { Body, Controller, Get, Param, Post, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Organization, User } from '@prisma/client';
import { ProductionService } from '@postmill-ai/nestjs-libraries/production/production.service';
import { ProductionApprovalDto, ProductionAssetDto, ProductionBatchDto, ProductionBuildDto, ProductionEditDto, ProductionSpeechDto, ProductionStatusDto, ProductionTaskResetDto, ProductionValueDto } from '@postmill-ai/nestjs-libraries/dtos/production/production.dto';
import { GetOrgFromRequest } from '@postmill-ai/nestjs-libraries/user/org.from.request';
import { GetUserFromRequest } from '@postmill-ai/nestjs-libraries/user/user.from.request';
import { ParseCuidPipe } from '@postmill-ai/nestjs-libraries/pipes/parse-cuid.pipe';
import { RequirePermission } from '@postmill-ai/backend/services/auth/rbac/require-permission.decorator';
import { CheckPolicies } from '@postmill-ai/backend/services/auth/permissions/permissions.ability';
import { AuthorizationActions as A, Sections as S } from '@postmill-ai/backend/services/auth/permissions/permission.exception.class';

@ApiTags('Production studio')
@Controller('/production/brands/:brandId')
// F6 gate (Agência+): mutations below carry STUDIO; workspace/output reads
// stay open. Service-level production stays ungated: the F7 Piloto
// (Profissional+) builds through it internally.
@CheckPolicies([A.Read, S.BRANDS])
export class ProductionController {
  constructor(private service: ProductionService) {}
  @Get('/') @RequirePermission('brands', 'read')
  workspace(@GetOrgFromRequest() org: Organization, @GetUserFromRequest() user: User, @Param('brandId', ParseCuidPipe) brand: string) { return this.service.workspace(org.id, brand, user); }
  @Post('/recipes') @CheckPolicies([A.Update, S.BRANDS], [A.Update, S.STUDIO]) @RequirePermission('brands', 'update')
  recipe(@GetOrgFromRequest() org: Organization, @Param('brandId', ParseCuidPipe) brand: string, @Body() body: ProductionValueDto) { return this.service.saveRecipe(org.id, brand, body.data); }
  @Put('/recipes/:id') @CheckPolicies([A.Update, S.BRANDS], [A.Update, S.STUDIO]) @RequirePermission('brands', 'update')
  editRecipe(@GetOrgFromRequest() org: Organization, @Param('brandId', ParseCuidPipe) brand: string, @Param('id', ParseCuidPipe) id: string, @Body() body: ProductionEditDto) { return this.service.saveRecipe(org.id, brand, body.data, id, body.revision); }
  @Post('/projects') @CheckPolicies([A.Update, S.BRANDS], [A.Update, S.STUDIO]) @RequirePermission('brands', 'update')
  create(@GetOrgFromRequest() org: Organization, @GetUserFromRequest() user: User, @Param('brandId', ParseCuidPipe) brand: string, @Body() body: ProductionBatchDto) { return this.service.create(org.id, brand, user.id, body.key, body.items, body.slotId); }
  @Put('/projects/:id') @CheckPolicies([A.Update, S.BRANDS], [A.Update, S.STUDIO]) @RequirePermission('brands', 'update')
  update(@GetOrgFromRequest() org: Organization, @Param('brandId', ParseCuidPipe) brand: string, @Param('id', ParseCuidPipe) id: string, @Body() body: ProductionEditDto) { return this.service.update(org.id, brand, id, body.revision, body.data); }
  @Put('/projects/:id/status') @CheckPolicies([A.Update, S.BRANDS], [A.Update, S.STUDIO]) @RequirePermission('brands', 'update')
  status(@GetOrgFromRequest() org: Organization, @Param('brandId', ParseCuidPipe) brand: string, @Param('id', ParseCuidPipe) id: string, @Body() body: ProductionStatusDto) { return this.service.status(org.id, brand, id, body.revision, body.status); }
  @Put('/assets') @CheckPolicies([A.Update, S.BRANDS], [A.Update, S.STUDIO]) @RequirePermission('brands', 'update')
  async asset(@GetOrgFromRequest() org: Organization, @GetUserFromRequest() user: User, @Param('brandId', ParseCuidPipe) brand: string, @Body() body: ProductionAssetDto) { await this.service.permission(org.id, user, 'read'); return this.service.asset(org.id, brand, body.revision, body.data); }
  @Post('/projects/:id/build') @CheckPolicies([A.Update, S.BRANDS], [A.Update, S.STUDIO], [A.Create, S.MEDIA]) @RequirePermission('brands', 'update')
  async build(@GetOrgFromRequest() org: Organization, @GetUserFromRequest() user: User, @Param('brandId', ParseCuidPipe) brand: string, @Param('id', ParseCuidPipe) id: string, @Body() body: ProductionBuildDto) { await this.service.permission(org.id, user, 'create'); await this.service.permission(org.id, user, 'read'); return this.service.build(org.id, brand, id, body.revision, body.format, user.id); }
  @Post('/projects/:id/speech') @CheckPolicies([A.Update, S.BRANDS], [A.Update, S.STUDIO], [A.Create, S.MEDIA]) @RequirePermission('brands', 'update')
  async speech(@GetOrgFromRequest() org: Organization, @GetUserFromRequest() user: User, @Param('brandId', ParseCuidPipe) brand: string, @Param('id', ParseCuidPipe) id: string, @Body() body: ProductionSpeechDto) { await this.service.permission(org.id, user, 'create'); return this.service.speech(org.id, brand, id, body.revision, body.sceneId, user.id); }
  @Get('/projects/:id/outputs/:outputId') @RequirePermission('brands', 'read')
  async review(@GetOrgFromRequest() org: Organization, @GetUserFromRequest() user: User, @Param('brandId', ParseCuidPipe) brand: string, @Param('id', ParseCuidPipe) id: string, @Param('outputId', ParseCuidPipe) outputId: string) { await this.service.permission(org.id, user, 'read'); return this.service.review(org.id, brand, id, outputId); }
  @Get('/projects/:id/outputs/:outputId/progress') @RequirePermission('brands', 'read')
  async progress(@GetOrgFromRequest() org: Organization, @GetUserFromRequest() user: User, @Param('brandId', ParseCuidPipe) brand: string, @Param('id', ParseCuidPipe) id: string, @Param('outputId', ParseCuidPipe) outputId: string) { await this.service.permission(org.id, user, 'read'); return this.service.progress(org.id, brand, id, outputId); }
  @Post('/projects/:id/outputs/:outputId/approve') @CheckPolicies([A.Update, S.BRANDS], [A.Update, S.STUDIO]) @RequirePermission('brands', 'update')
  async approve(@GetOrgFromRequest() org: Organization, @GetUserFromRequest() user: User, @Param('brandId', ParseCuidPipe) brand: string, @Param('id', ParseCuidPipe) id: string, @Param('outputId', ParseCuidPipe) outputId: string, @Body() _body: ProductionApprovalDto) { await this.service.permission(org.id, user, 'read'); return this.service.approve(org.id, brand, id, outputId, user.id, _body.fingerprint); }
  @Post('/projects/:id/outputs/:outputId/render') @CheckPolicies([A.Update, S.BRANDS], [A.Update, S.STUDIO], [A.Create, S.MEDIA]) @RequirePermission('brands', 'update')
  async render(@GetOrgFromRequest() org: Organization, @GetUserFromRequest() user: User, @Param('brandId', ParseCuidPipe) brand: string, @Param('id', ParseCuidPipe) id: string, @Param('outputId', ParseCuidPipe) outputId: string) { await this.service.permission(org.id, user, 'read'); await this.service.permission(org.id, user, 'create'); return this.service.render(org.id, brand, id, outputId, user.id); }
  @Post('/projects/:id/outputs/:outputId/render-video') @CheckPolicies([A.Update, S.BRANDS], [A.Update, S.STUDIO], [A.Create, S.MEDIA], [A.Create, S.VIDEO_EXPORTS]) @RequirePermission('brands', 'update')
  async renderVideo(@GetOrgFromRequest() org: Organization, @GetUserFromRequest() user: User, @Param('brandId', ParseCuidPipe) brand: string, @Param('id', ParseCuidPipe) id: string, @Param('outputId', ParseCuidPipe) outputId: string) { await this.service.permission(org.id, user, 'read'); await this.service.permission(org.id, user, 'create'); return this.service.render(org.id, brand, id, outputId, user.id, true); }
  @Post('/projects/:id/tasks/:taskId/reset') @CheckPolicies([A.Update, S.BRANDS], [A.Update, S.STUDIO], [A.Create, S.MEDIA]) @RequirePermission('brands', 'update')
  async resetTask(@GetOrgFromRequest() org: Organization, @GetUserFromRequest() user: User, @Param('brandId', ParseCuidPipe) brand: string, @Param('id', ParseCuidPipe) id: string, @Param('taskId', ParseCuidPipe) taskId: string, @Body() body: ProductionTaskResetDto) { await this.service.permission(org.id, user, 'create'); return this.service.resetTask(org.id, brand, id, taskId, body.note, user.id); }
  @Post('/projects/:id/outputs/:outputId/calendar') @CheckPolicies([A.Update, S.BRANDS], [A.Update, S.STUDIO], [A.Create, S.POSTS_PER_MONTH]) @RequirePermission('brands', 'update')
  async handoff(@GetOrgFromRequest() org: Organization, @GetUserFromRequest() user: User, @Param('brandId', ParseCuidPipe) brand: string, @Param('id', ParseCuidPipe) id: string, @Param('outputId', ParseCuidPipe) outputId: string) { await this.service.permission(org.id, user, 'read'); await this.service.permission(org.id, user, 'create', 'posts'); return this.service.handoff(org.id, brand, id, outputId, user.id); }
}
