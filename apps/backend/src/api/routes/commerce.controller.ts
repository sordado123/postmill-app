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
  StreamableFile,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Organization, User } from '@prisma/client';
import type { Request, Response } from 'express';
import { CommerceAutomationService } from '@postmill-ai/nestjs-libraries/commerce/commerce-automation.service';
import { CommerceService } from '@postmill-ai/nestjs-libraries/commerce/commerce.service';
import {
  ConsentLinkDto, RefineIntentDto,
  CommerceEditDto,
  CommerceValueDto,
  ExperimentStatusDto,
  InteractionStatusDto,
  PageStatusDto,
  PortalLinkDto,
  PublicOptInConfirmDto,
  PublicOptInResendDto,
  PublicSubmitDto,
  PublicViewDto,
  SalesImportDto,
} from '@postmill-ai/nestjs-libraries/dtos/commerce/commerce.dto';
import { GetOrgFromRequest } from '@postmill-ai/nestjs-libraries/user/org.from.request';
import { GetUserFromRequest } from '@postmill-ai/nestjs-libraries/user/user.from.request';
import { ParseCuidPipe } from '@postmill-ai/nestjs-libraries/pipes/parse-cuid.pipe';
import { RequirePermission } from '@postmill-ai/backend/services/auth/rbac/require-permission.decorator';
import { CheckPolicies } from '@postmill-ai/backend/services/auth/permissions/permissions.ability';
import {
  AuthorizationActions as A,
  Sections as S,
} from '@postmill-ai/backend/services/auth/permissions/permission.exception.class';

// Phase 8. Mutations inherit the global read-only/billing guard (402) and
// RBAC (403) exactly like the pilot controller.
@ApiTags('Community, sales and agency')
@Controller('/commerce/brands/:brandId')
@CheckPolicies([A.Read, S.BRANDS])
export class CommerceController {
  constructor(private commerce: CommerceService, private automation: CommerceAutomationService) {}

  @Post('/interactions/:id/refine')
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @CheckPolicies([A.Update, S.BRANDS])
  @RequirePermission('brands', 'update')
  refine(@GetOrgFromRequest() org: Organization, @GetUserFromRequest() user: User,
    @Param('brandId', ParseCuidPipe) brand: string, @Param('id', ParseCuidPipe) id: string,
    @Body() body: RefineIntentDto) {
    return this.automation.refine(org.id, brand, user.id, id, body);
  }

  @Post('/interactions/:id/social-consent')
  @CheckPolicies([A.Update, S.BRANDS])
  @RequirePermission('brands', 'update')
  link(@GetOrgFromRequest() org: Organization, @GetUserFromRequest() user: User,
    @Param('brandId', ParseCuidPipe) brand: string, @Param('id', ParseCuidPipe) id: string,
    @Body() body: ConsentLinkDto) {
    return this.automation.link(org.id, brand, user.id, id, body.contactId);
  }

  @Post('/contacts/:id/unlink-social')
  @CheckPolicies([A.Read, S.BRANDS])
  @RequirePermission('brands', 'update')
  unlink(@GetOrgFromRequest() org: Organization, @GetUserFromRequest() user: User,
    @Param('brandId', ParseCuidPipe) brand: string, @Param('id', ParseCuidPipe) id: string) {
    return this.automation.unlink(org.id, brand, user.id, id);
  }
  @Get('/')
  @CheckPolicies([A.Read, S.BRANDS])
  @RequirePermission('brands', 'read')
  @Header('Cache-Control', 'private, no-store')
  workspace(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Param('brandId', ParseCuidPipe) brand: string,
  ) {
    return this.commerce.workspace(org.id, brand, user.id);
  }
  @Post('/contacts')
  @CheckPolicies([A.Update, S.BRANDS])
  @RequirePermission('brands', 'update')
  createContact(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Param('brandId', ParseCuidPipe) brand: string,
    @Body() body: CommerceValueDto,
  ) {
    return this.commerce.createContact(org.id, brand, user.id, body.data);
  }
  @Put('/contacts/:id')
  @CheckPolicies([A.Update, S.BRANDS])
  @RequirePermission('brands', 'update')
  updateContact(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Param('brandId', ParseCuidPipe) brand: string,
    @Param('id', ParseCuidPipe) id: string,
    @Body() body: CommerceEditDto,
  ) {
    return this.commerce.updateContact(
      org.id,
      brand,
      user.id,
      id,
      body.data,
      body.revision,
    );
  }
  // LGPD rights (audit M9): erasure/export are never plan-gated; erasure is
  // also exempt from the read-only billing block (PoliciesGuard).
  @Delete('/contacts/:id')
  @RequirePermission('brands', 'update')
  deleteContact(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Param('brandId', ParseCuidPipe) brand: string,
    @Param('id', ParseCuidPipe) id: string,
  ) {
    return this.commerce.deleteContact(org.id, brand, user.id, id);
  }
  @Get('/contacts/:id/export')
  @RequirePermission('brands', 'read')
  @Header('Cache-Control', 'private, no-store')
  exportContact(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Param('brandId', ParseCuidPipe) brand: string,
    @Param('id', ParseCuidPipe) id: string,
  ) {
    return this.commerce.exportContact(org.id, brand, user.id, id);
  }
  @Post('/interactions')
  @CheckPolicies([A.Update, S.BRANDS])
  @RequirePermission('brands', 'update')
  addInteraction(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Param('brandId', ParseCuidPipe) brand: string,
    @Body() body: CommerceValueDto,
  ) {
    return this.commerce.addInteraction(org.id, brand, user.id, body.data);
  }
  @Post('/interactions/sync-social')
  @CheckPolicies([A.Update, S.BRANDS])
  @RequirePermission('brands', 'update')
  syncSocial(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Param('brandId', ParseCuidPipe) brand: string,
  ) {
    return this.commerce.syncSocial(org.id, brand, user.id);
  }
  @Put('/interactions/:id/status')
  @CheckPolicies([A.Update, S.BRANDS])
  @RequirePermission('brands', 'update')
  interactionStatus(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Param('brandId', ParseCuidPipe) brand: string,
    @Param('id', ParseCuidPipe) id: string,
    @Body() body: InteractionStatusDto,
  ) {
    return this.commerce.interactionStatus(
      org.id,
      brand,
      user.id,
      id,
      body.status,
    );
  }
  @Post('/pages')
  @CheckPolicies([A.Update, S.BRANDS])
  @RequirePermission('brands', 'update')
  createPage(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Param('brandId', ParseCuidPipe) brand: string,
    @Body() body: CommerceValueDto,
  ) {
    return this.commerce.savePage(org.id, brand, user.id, body.data);
  }
  @Put('/pages/:id')
  @CheckPolicies([A.Update, S.BRANDS])
  @RequirePermission('brands', 'update')
  updatePage(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Param('brandId', ParseCuidPipe) brand: string,
    @Param('id', ParseCuidPipe) id: string,
    @Body() body: CommerceEditDto,
  ) {
    return this.commerce.savePage(
      org.id,
      brand,
      user.id,
      body.data,
      id,
      body.revision,
    );
  }
  @Put('/pages/:id/status')
  @CheckPolicies([A.Update, S.BRANDS])
  @RequirePermission('brands', 'update')
  pageStatus(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Param('brandId', ParseCuidPipe) brand: string,
    @Param('id', ParseCuidPipe) id: string,
    @Body() body: PageStatusDto,
  ) {
    return this.commerce.pageStatus(
      org.id,
      brand,
      user.id,
      id,
      body.status,
      body.revision,
    );
  }
  // No caller-supplied origin (audit L2): the tracked/QR URL is built from
  // the configured FRONTEND_URL, so it cannot become a phishing QR.
  @Get('/pages/:id/link')
  @CheckPolicies([A.Read, S.BRANDS])
  @RequirePermission('brands', 'read')
  @Header('Cache-Control', 'private, no-store')
  pageLink(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Param('brandId', ParseCuidPipe) brand: string,
    @Param('id', ParseCuidPipe) id: string,
  ) {
    return this.commerce.pageLink(org.id, brand, user.id, id);
  }
  @Post('/experiments')
  @CheckPolicies([A.Update, S.BRANDS])
  @RequirePermission('brands', 'update')
  createExperiment(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Param('brandId', ParseCuidPipe) brand: string,
    @Body() body: CommerceValueDto,
  ) {
    return this.commerce.saveExperiment(org.id, brand, user.id, body.data);
  }
  @Put('/experiments/:id')
  @CheckPolicies([A.Update, S.BRANDS])
  @RequirePermission('brands', 'update')
  updateExperiment(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Param('brandId', ParseCuidPipe) brand: string,
    @Param('id', ParseCuidPipe) id: string,
    @Body() body: CommerceEditDto,
  ) {
    return this.commerce.saveExperiment(
      org.id,
      brand,
      user.id,
      body.data,
      id,
      body.revision,
    );
  }
  @Put('/experiments/:id/status')
  @CheckPolicies([A.Update, S.BRANDS])
  @RequirePermission('brands', 'update')
  experimentStatus(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Param('brandId', ParseCuidPipe) brand: string,
    @Param('id', ParseCuidPipe) id: string,
    @Body() body: ExperimentStatusDto,
  ) {
    return this.commerce.experimentStatus(
      org.id,
      brand,
      user.id,
      id,
      body.status,
      body.revision,
    );
  }
  @Post('/sales/import')
  @CheckPolicies([A.Update, S.BRANDS])
  @RequirePermission('brands', 'update')
  importSales(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Param('brandId', ParseCuidPipe) brand: string,
    @Body() body: SalesImportDto,
  ) {
    return this.commerce.importSales(org.id, brand, user.id, body);
  }
  @Post('/rules')
  @CheckPolicies([A.Update, S.BRANDS])
  @RequirePermission('brands', 'update')
  createRule(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Param('brandId', ParseCuidPipe) brand: string,
    @Body() body: CommerceValueDto,
  ) {
    return this.commerce.saveRule(org.id, brand, user.id, body.data);
  }
  @Put('/rules/:id')
  @CheckPolicies([A.Update, S.BRANDS])
  @RequirePermission('brands', 'update')
  updateRule(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Param('brandId', ParseCuidPipe) brand: string,
    @Param('id', ParseCuidPipe) id: string,
    @Body() body: CommerceEditDto,
  ) {
    return this.commerce.saveRule(
      org.id,
      brand,
      user.id,
      body.data,
      id,
      body.revision,
    );
  }
  @Put('/personalization')
  @CheckPolicies([A.Update, S.BRANDS])
  @RequirePermission('brands', 'update')
  personalization(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Param('brandId', ParseCuidPipe) brand: string,
    @Body() body: CommerceEditDto,
  ) {
    return this.commerce.savePersonalization(
      org.id,
      brand,
      user.id,
      body.data,
      body.revision,
    );
  }
  @Post('/portal-links')
  @CheckPolicies([A.Update, S.EXTERNAL_LINK])
  @RequirePermission('brands', 'update')
  @Header('Cache-Control', 'private, no-store')
  createPortalLink(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Param('brandId', ParseCuidPipe) brand: string,
    @Body() body: PortalLinkDto,
  ) {
    return this.commerce.createPortalLink(
      org.id,
      brand,
      user.id,
      body.label,
      body.expiresInDays,
    );
  }
  // Revoking a public capability is a safety action: no plan gate and
  // exempt from read-only block, mirroring calendar-share (docs D-02).
  @Post('/portal-links/:id/revoke')
  @RequirePermission('brands', 'update')
  revokePortalLink(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Param('brandId', ParseCuidPipe) brand: string,
    @Param('id', ParseCuidPipe) id: string,
  ) {
    return this.commerce.revokePortalLink(org.id, brand, user.id, id);
  }
  @Get('/report.html')
  @CheckPolicies([A.Read, S.BRANDS])
  @RequirePermission('brands', 'read')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Cache-Control', 'private, no-store')
  async reportHtml(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Param('brandId', ParseCuidPipe) brand: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const html = await this.commerce.reportHtml(org.id, brand, user.id);
    res.setHeader(
      'Content-Disposition',
      'inline; filename="relatorio-organicat.html"',
    );
    return html;
  }
  @Get('/report.pdf')
  @CheckPolicies([A.Read, S.PDF_REPORTS])
  @RequirePermission('brands', 'read')
  @Header('Cache-Control', 'private, no-store')
  async reportPdf(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Param('brandId', ParseCuidPipe) brand: string,
  ) {
    const pdf = await this.commerce.reportPdf(org.id, brand, user.id);
    return new StreamableFile(pdf, {
      type: 'application/pdf',
      disposition: 'attachment; filename="relatorio-organicat.pdf"',
    });
  }
}

@ApiTags('Agency')
@Controller('/commerce/agency')
// F8 gate (Agência+): the consolidated multi-client overview. Single-brand
// commerce core (CRM/contacts, interactions, sales pages, experiments,
// sales import, rules, personalization, HTML report) intentionally stays
// on the lower tiers; portal-link creation is already EXTERNAL_LINK
// (Agência+) and PDF report already PDF_REPORTS (Agência+). Revoking a
// portal link and deleting a contact stay ungated (safety/LGPD).
@CheckPolicies([A.Read, S.BRANDS], [A.Read, S.AGENCY])
export class AgencyController {
  constructor(private commerce: CommerceService) {}
  @Get('/')
  @CheckPolicies([A.Read, S.BRANDS], [A.Read, S.AGENCY])
  @RequirePermission('brands', 'read')
  @Header('Cache-Control', 'private, no-store')
  overview(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
  ) {
    return this.commerce.agencyOverview(org.id, user.id);
  }
}

// Public surfaces: published sales page, form capture and client portal.
// Throttled; only PUBLISHED pages and unexpired/unrevoked portal tokens.
@ApiTags('Public commerce')
@Controller('/public/commerce')
export class PublicCommerceController {
  constructor(private commerce: CommerceService) {}
  @Get('/pages/:id')
  @Throttle({ default: { limit: 120, ttl: 60000 } })
  @Header('Cache-Control', 'private, no-store')
  page(
    @Param('id', ParseCuidPipe) id: string,
    @Query('visitor') visitor?: string,
    @Query('tracking') tracking?: string,
    @Query('slug') slug?: string,
  ) {
    // Visitor identifier is honoured only with explicit tracking opt-in.
    return this.commerce.publicPage(id, visitor, tracking === '1', slug);
  }
  @Post('/pages/:id/view')
  @Throttle({ default: { limit: 120, ttl: 60000 } })
  view(@Param('id', ParseCuidPipe) id: string, @Body() body: PublicViewDto) {
    return this.commerce.publicEvent(id, 'VIEW', body);
  }
  @Post('/pages/:id/submit')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  submit(
    @Param('id', ParseCuidPipe) id: string,
    @Body() body: PublicSubmitDto,
  ) {
    return this.commerce.publicSubmit(id, body);
  }
  // Double opt-in (2026-12-28): confirm is a POST from the pt-BR confirm
  // page button, never a bare GET, so mail-scanner link prefetching cannot
  // confirm a lead. Token is single-use + expiring, stored only as hash.
  @Post('/opt-in/confirm')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @Header('Cache-Control', 'private, no-store')
  confirmOptIn(@Body() body: PublicOptInConfirmDto) {
    return this.commerce.confirmLeadOptIn(body.token);
  }
  @Post('/pages/:id/opt-in/resend')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Header('Cache-Control', 'private, no-store')
  resendOptIn(
    @Param('id', ParseCuidPipe) id: string,
    @Body() body: PublicOptInResendDto,
  ) {
    return this.commerce.resendLeadOptIn(id, body.email);
  }
  @Get('/portal/:token')
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  @Header('Cache-Control', 'private, no-store')
  portal(@Param('token') token: string, @Req() _req: Request) {
    return this.commerce.portalView(token);
  }
}
