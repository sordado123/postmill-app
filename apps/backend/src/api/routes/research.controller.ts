import { Body, Controller, Get, Param, Post, Put } from '@nestjs/common';
import { Organization, User } from '@prisma/client';
import { ApiTags } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { ResearchService } from '@postmill-ai/nestjs-libraries/research/research.service';
import { GetOrgFromRequest } from '@postmill-ai/nestjs-libraries/user/org.from.request';
import { GetUserFromRequest } from '@postmill-ai/nestjs-libraries/user/user.from.request';
import { ParseCuidPipe } from '@postmill-ai/nestjs-libraries/pipes/parse-cuid.pipe';
import { RequirePermission } from '@postmill-ai/backend/services/auth/rbac/require-permission.decorator';
import { CheckPolicies } from '@postmill-ai/backend/services/auth/permissions/permissions.ability';
import { AuthorizationActions, Sections } from '@postmill-ai/backend/services/auth/permissions/permission.exception.class';
import { CreateResearchIdeaDto, EditResearchIdeaDto, CreateResearchSourceDto, GenerateStrategyDto, ImportResearchObservationsDto, StrategySettingsDto, UpdateResearchIdeaDto, UpdateResearchSourceDto, UpdateStrategySlotDto } from '@postmill-ai/nestjs-libraries/dtos/research/research.dto';
class AnalyzeResearchIdeaDto { @IsIn(['LOCAL','AI']) mode!: 'LOCAL' | 'AI'; }

@ApiTags('Research and strategy')
@Controller('/research/brands/:brandId')
// F5 gate (Profissional+): mutations below carry INTELLIGENCE; workspace/
// calendar reads stay open so a downgraded org can still see its data.
@CheckPolicies([AuthorizationActions.Read, Sections.BRANDS])
export class ResearchController {
  constructor(private service: ResearchService) {}
  @Get('/')
  @RequirePermission('brands','read')
  workspace(@GetOrgFromRequest() org: Organization,@Param('brandId',ParseCuidPipe) brand: string) { return this.service.workspace(org.id,brand); }
  @Get('/calendar')
  @RequirePermission('brands','read')
  calendar(@GetOrgFromRequest() org: Organization,@Param('brandId',ParseCuidPipe) brand: string) { return this.service.calendar(org.id,brand); }
  @Post('/sources')
  @CheckPolicies([AuthorizationActions.Update, Sections.BRANDS], [AuthorizationActions.Update, Sections.INTELLIGENCE])
  @RequirePermission('brands','update')
  createSource(@GetOrgFromRequest() org: Organization,@Param('brandId',ParseCuidPipe) brand: string,@Body() body: CreateResearchSourceDto) { return this.service.createSource(org.id,brand,body); }
  @Put('/sources/:id')
  @CheckPolicies([AuthorizationActions.Update, Sections.BRANDS], [AuthorizationActions.Update, Sections.INTELLIGENCE])
  @RequirePermission('brands','update')
  updateSource(@GetOrgFromRequest() org: Organization,@Param('brandId',ParseCuidPipe) brand: string,@Param('id',ParseCuidPipe) id: string,@Body() body: UpdateResearchSourceDto) { return this.service.updateSource(org.id,brand,id,body); }
  @Post('/sources/:id/import')
  @CheckPolicies([AuthorizationActions.Update, Sections.BRANDS], [AuthorizationActions.Update, Sections.INTELLIGENCE])
  @RequirePermission('brands','update')
  importReferences(@GetOrgFromRequest() org: Organization,@Param('brandId',ParseCuidPipe) brand: string,@Param('id',ParseCuidPipe) id: string,@Body() body: ImportResearchObservationsDto) { return this.service.importObservations(org.id,brand,id,body.items); }
  @Post('/sources/:id/collect')
  @CheckPolicies([AuthorizationActions.Update, Sections.BRANDS], [AuthorizationActions.Update, Sections.INTELLIGENCE])
  @RequirePermission('brands','update')
  collect(@GetOrgFromRequest() org: Organization,@Param('brandId',ParseCuidPipe) brand: string,@Param('id',ParseCuidPipe) id: string) { return this.service.collectFeed(org.id,brand,id); }
  @Post('/own-library')
  @CheckPolicies([AuthorizationActions.Update, Sections.BRANDS], [AuthorizationActions.Update, Sections.INTELLIGENCE])
  @RequirePermission('brands','update')
  ownLibrary(@GetOrgFromRequest() org: Organization,@GetUserFromRequest() user: User,@Param('brandId',ParseCuidPipe) brand: string) { return this.service.collectOwn(org.id,brand,user.id,user.isSuperAdmin); }
  @Post('/ideas')
  @CheckPolicies([AuthorizationActions.Update, Sections.BRANDS], [AuthorizationActions.Update, Sections.INTELLIGENCE])
  @RequirePermission('brands','update')
  createIdea(@GetOrgFromRequest() org: Organization,@Param('brandId',ParseCuidPipe) brand: string,@Body() body: CreateResearchIdeaDto) { return this.service.createIdea(org.id,brand,body); }
  @Put('/ideas/:id/content')
  @CheckPolicies([AuthorizationActions.Update, Sections.BRANDS], [AuthorizationActions.Update, Sections.INTELLIGENCE])
  @RequirePermission('brands','update')
  editIdea(@GetOrgFromRequest() org: Organization,@Param('brandId',ParseCuidPipe) brand: string,@Param('id',ParseCuidPipe) id: string,@Body() body: EditResearchIdeaDto) { return this.service.editIdea(org.id,brand,id,body); }
  @Put('/ideas/:id')
  @CheckPolicies([AuthorizationActions.Update, Sections.BRANDS], [AuthorizationActions.Update, Sections.INTELLIGENCE])
  @RequirePermission('brands','update')
  updateIdea(@GetOrgFromRequest() org: Organization,@Param('brandId',ParseCuidPipe) brand: string,@Param('id',ParseCuidPipe) id: string,@Body() body: UpdateResearchIdeaDto) { return this.service.updateIdea(org.id,brand,id,body); }
  @Post('/ideas/:id/analyze')
  @CheckPolicies([AuthorizationActions.Update, Sections.BRANDS], [AuthorizationActions.Update, Sections.INTELLIGENCE])
  @RequirePermission('brands','update')
  analyze(@GetOrgFromRequest() org: Organization,@GetUserFromRequest() user: User,@Param('brandId',ParseCuidPipe) brand: string,@Param('id',ParseCuidPipe) id: string,@Body() body: AnalyzeResearchIdeaDto) { return this.service.analyzeIdea(org.id,brand,id,user.id,body.mode==='AI'); }
  @Put('/strategy')
  @CheckPolicies([AuthorizationActions.Update, Sections.BRANDS], [AuthorizationActions.Update, Sections.INTELLIGENCE])
  @RequirePermission('brands','update')
  settings(@GetOrgFromRequest() org: Organization,@Param('brandId',ParseCuidPipe) brand: string,@Body() body: StrategySettingsDto) { return this.service.saveSettings(org.id,brand,body); }
  @Post('/strategy/generate')
  @CheckPolicies([AuthorizationActions.Update, Sections.BRANDS], [AuthorizationActions.Update, Sections.INTELLIGENCE])
  @RequirePermission('brands','update')
  generate(@GetOrgFromRequest() org: Organization,@Param('brandId',ParseCuidPipe) brand: string,@Body() body: GenerateStrategyDto) { return this.service.generateStrategy(org.id,brand,body); }
  @Put('/strategy/slots/:id')
  @CheckPolicies([AuthorizationActions.Update, Sections.BRANDS], [AuthorizationActions.Update, Sections.INTELLIGENCE])
  @RequirePermission('brands','update')
  slot(@GetOrgFromRequest() org: Organization,@Param('brandId',ParseCuidPipe) brand: string,@Param('id',ParseCuidPipe) id: string,@Body() body: UpdateStrategySlotDto) { return this.service.updateSlot(org.id,brand,id,body); }
}
