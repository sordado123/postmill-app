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
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Organization, User } from '@prisma/client';
import { ProductsService } from '@postmill-ai/nestjs-libraries/growth/products.service';
import { GetOrgFromRequest } from '@postmill-ai/nestjs-libraries/user/org.from.request';
import { GetUserFromRequest } from '@postmill-ai/nestjs-libraries/user/user.from.request';
import { ParseCuidPipe } from '@postmill-ai/nestjs-libraries/pipes/parse-cuid.pipe';
import { RequirePermission } from '@postmill-ai/backend/services/auth/rbac/require-permission.decorator';
import { CheckPolicies } from '@postmill-ai/backend/services/auth/permissions/permissions.ability';
import {
  AuthorizationActions as A,
  Sections as S,
} from '@postmill-ai/backend/services/auth/permissions/permission.exception.class';

// Produtos (growth): catalogo, modelos de video por produto, variacoes com
// roteiro BYOK, atribuicao de vendas e ranking do piloto. Auth copiada do
// commerce.controller: plan gate Sections.BRANDS (402) + RBAC brands (403);
// o service repete a checagem de permissao efetiva e escopa tudo por org.
// Bodies sao validados com zod strict no service (sem DTO proprio neste
// recorte; a integracao pode promover para DTOs sem mudar as rotas).
@ApiTags('Products')
@Controller('/products')
@CheckPolicies([A.Read, S.BRANDS])
export class ProductsController {
  constructor(private products: ProductsService) {}

  @Get('/')
  @CheckPolicies([A.Read, S.BRANDS])
  @RequirePermission('brands', 'read')
  @Header('Cache-Control', 'private, no-store')
  list(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Query('brandId') brandId?: string,
    @Query('search') search?: string,
    @Query('status') status?: string,
  ) {
    return this.products.list(org.id, user.id, { brandId, search, status });
  }

  // Rotas fixas antes de /:id para nao colidirem com o ParseCuidPipe.
  @Get('/stats')
  @CheckPolicies([A.Read, S.BRANDS])
  @RequirePermission('brands', 'read')
  @Header('Cache-Control', 'private, no-store')
  stats(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Query('productId') productId?: string,
  ) {
    return this.products.stats(org.id, user.id, productId);
  }

  @Get('/ranking')
  @CheckPolicies([A.Read, S.BRANDS])
  @RequirePermission('brands', 'read')
  @Header('Cache-Control', 'private, no-store')
  ranking(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Query('productId') productId?: string,
  ) {
    return this.products.ranking(org.id, user.id, productId);
  }

  @Post('/')
  @CheckPolicies([A.Update, S.BRANDS])
  @RequirePermission('brands', 'update')
  create(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Body() body: Record<string, unknown>,
  ) {
    return this.products.create(org.id, user.id, body);
  }

  @Post('/import-csv')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @CheckPolicies([A.Update, S.BRANDS])
  @RequirePermission('brands', 'update')
  importCsv(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Body() body: Record<string, unknown>,
  ) {
    return this.products.importCsv(org.id, user.id, body);
  }

  @Post('/sales/import')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @CheckPolicies([A.Update, S.BRANDS])
  @RequirePermission('brands', 'update')
  importSales(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Body() body: Record<string, unknown>,
  ) {
    return this.products.importSales(org.id, user.id, body);
  }

  @Get('/:id')
  @CheckPolicies([A.Read, S.BRANDS])
  @RequirePermission('brands', 'read')
  @Header('Cache-Control', 'private, no-store')
  get(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Param('id', ParseCuidPipe) id: string,
  ) {
    return this.products.get(org.id, user.id, id);
  }

  @Put('/:id')
  @CheckPolicies([A.Update, S.BRANDS])
  @RequirePermission('brands', 'update')
  update(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Param('id', ParseCuidPipe) id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.products.update(org.id, user.id, id, body);
  }

  @Delete('/:id')
  @CheckPolicies([A.Update, S.BRANDS])
  @RequirePermission('brands', 'update')
  remove(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Param('id', ParseCuidPipe) id: string,
  ) {
    return this.products.remove(org.id, user.id, id);
  }

  @Post('/:id/templates')
  @CheckPolicies([A.Update, S.BRANDS])
  @RequirePermission('brands', 'update')
  createTemplate(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Param('id', ParseCuidPipe) id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.products.createTemplate(org.id, user.id, id, body);
  }

  @Put('/:id/templates/:templateId')
  @CheckPolicies([A.Update, S.BRANDS])
  @RequirePermission('brands', 'update')
  updateTemplate(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Param('id', ParseCuidPipe) id: string,
    @Param('templateId', ParseCuidPipe) templateId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.products.updateTemplate(org.id, user.id, id, templateId, body);
  }

  @Delete('/:id/templates/:templateId')
  @CheckPolicies([A.Update, S.BRANDS])
  @RequirePermission('brands', 'update')
  removeTemplate(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Param('id', ParseCuidPipe) id: string,
    @Param('templateId', ParseCuidPipe) templateId: string,
  ) {
    return this.products.removeTemplate(org.id, user.id, id, templateId);
  }

  @Post('/:id/generate')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @CheckPolicies([A.Update, S.BRANDS])
  @RequirePermission('brands', 'update')
  generate(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Param('id', ParseCuidPipe) id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.products.generate(org.id, user.id, id, body);
  }

  @Get('/:id/generations')
  @CheckPolicies([A.Read, S.BRANDS])
  @RequirePermission('brands', 'read')
  @Header('Cache-Control', 'private, no-store')
  generations(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Param('id', ParseCuidPipe) id: string,
  ) {
    return this.products.generations(org.id, user.id, id);
  }

  @Get('/:id/stats')
  @CheckPolicies([A.Read, S.BRANDS])
  @RequirePermission('brands', 'read')
  @Header('Cache-Control', 'private, no-store')
  productStats(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Param('id', ParseCuidPipe) id: string,
  ) {
    return this.products.stats(org.id, user.id, id);
  }
}
