import {
  Body, Controller, Delete, Get, HttpException, Param, Post, Query, UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsInt, IsISO8601, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { User } from '@prisma/client';
import { GetUserFromRequest } from '@postmill-ai/nestjs-libraries/user/user.from.request';
import { AdminOpsService } from '@postmill-ai/nestjs-libraries/admin-ops/admin-ops.service';
import { SuperAdminGuard } from '@postmill-ai/backend/services/auth/rbac/super-admin.guard';

const TIERS = ['STARTER', 'PRO', 'TEAM', 'AGENCY'];

export class GrantPlanDto {
  @IsIn(TIERS) tier!: string;
  @IsOptional() @IsInt() @Min(1) @Max(3650) days?: number | null;
  @IsString() @MinLength(8) @MaxLength(500) reason!: string;
}
export class ReasonDto {
  @IsString() @MinLength(8) @MaxLength(500) reason!: string;
}
export class CreateCouponDto {
  @IsString() @MaxLength(40) code!: string;
  @IsIn(['PERCENT', 'FIXED']) kind!: string;
  @IsInt() @Min(1) value!: number;
  @IsOptional() @IsIn(TIERS) tier?: string | null;
  @IsOptional() @IsInt() @Min(1) @Max(100000) maxRedemptions?: number | null;
  @IsOptional() @IsISO8601() validFrom?: string | null;
  @IsOptional() @IsISO8601() validUntil?: string | null;
}
export class RedeemCouponDto {
  @IsString() @MaxLength(40) code!: string;
  @IsIn(TIERS) tier!: string;
}
export class ReviewAbuseDto {
  @IsOptional() @IsBoolean() release?: boolean;
  @IsString() @MinLength(8) @MaxLength(500) note!: string;
}

/**
 * Organicat Phase 9 slice A operator surface (F9-01/F9-02). Registered in
 * `authenticatedController`; SuperAdminGuard is the structural gate and the
 * per-handler check is defense in depth (same pattern as AdminOrgsController).
 * A common operator/member gets 403 on every route here.
 */
@ApiTags('Admin Ops')
@Controller('/admin/ops')
@UseGuards(SuperAdminGuard)
export class AdminOpsController {
  constructor(private readonly _ops: AdminOpsService) {}

  private _assertSuperAdmin(user: User) {
    if (!user?.isSuperAdmin) throw new HttpException('Unauthorized', 403);
  }

  @Get('/overview')
  overview(@GetUserFromRequest() user: User) {
    this._assertSuperAdmin(user);
    return this._ops.overview(user);
  }

  @Get('/organizations')
  organizations(
    @GetUserFromRequest() user: User,
    @Query('search') search?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string
  ) {
    this._assertSuperAdmin(user);
    return this._ops.listOrganizations(user, {
      search, limit: limit ? Number(limit) : undefined,
      offset: offset ? Number(offset) : undefined,
    });
  }

  @Post('/organizations/:orgId/grant')
  grant(@GetUserFromRequest() user: User, @Param('orgId') orgId: string, @Body() body: GrantPlanDto) {
    this._assertSuperAdmin(user);
    return this._ops.grantPlan(user, orgId, body);
  }

  @Get('/grants')
  grants(@GetUserFromRequest() user: User, @Query('status') status?: string) {
    this._assertSuperAdmin(user);
    return this._ops.listGrants(user, status);
  }

  @Post('/grants/:grantId/expire')
  expireGrant(@GetUserFromRequest() user: User, @Param('grantId') grantId: string, @Body() body: ReasonDto) {
    this._assertSuperAdmin(user);
    return this._ops.expireGrant(user, grantId, body);
  }

  @Get('/coupons')
  coupons(@GetUserFromRequest() user: User) {
    this._assertSuperAdmin(user);
    return this._ops.listCoupons(user);
  }

  @Post('/coupons')
  createCoupon(@GetUserFromRequest() user: User, @Body() body: CreateCouponDto) {
    this._assertSuperAdmin(user);
    return this._ops.createCoupon(user, body);
  }

  @Delete('/coupons/:couponId')
  deactivateCoupon(@GetUserFromRequest() user: User, @Param('couponId') couponId: string) {
    this._assertSuperAdmin(user);
    return this._ops.deactivateCoupon(user, couponId);
  }

  @Post('/organizations/:orgId/coupons/redeem')
  redeemCoupon(
    @GetUserFromRequest() user: User, @Param('orgId') orgId: string, @Body() body: RedeemCouponDto
  ) {
    this._assertSuperAdmin(user);
    return this._ops.redeemCoupon(user, orgId, body.code, body.tier);
  }

  @Get('/impersonations')
  impersonations(@GetUserFromRequest() user: User) {
    this._assertSuperAdmin(user);
    return this._ops.listImpersonations(user);
  }

  @Post('/organizations/:orgId/abuse/evaluate')
  evaluateAbuse(@GetUserFromRequest() user: User, @Param('orgId') orgId: string) {
    this._assertSuperAdmin(user);
    return this._ops.evaluateAbuse(user, orgId);
  }

  @Get('/abuse-cases')
  abuseCases(@GetUserFromRequest() user: User, @Query('status') status?: string) {
    this._assertSuperAdmin(user);
    return this._ops.listAbuseCases(user, status);
  }

  @Post('/abuse-cases/:caseId/review')
  reviewAbuse(
    @GetUserFromRequest() user: User, @Param('caseId') caseId: string, @Body() body: ReviewAbuseDto
  ) {
    this._assertSuperAdmin(user);
    return this._ops.reviewAbuseCase(user, caseId, body);
  }
}
