import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUrl, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';
export class CreateResearchSourceDto {
  @IsString() @MaxLength(120) name!: string;
  @IsIn(['MANUAL','RSS']) kind!: 'MANUAL' | 'RSS';
  @IsOptional() @IsUrl({ protocols: ['https'], require_protocol: true, disallow_auth: true }) @MaxLength(2048) url?: string;
  @IsIn(['UNVERIFIED','REFERENCE','OWNED']) rights!: string;
  @IsString() @MaxLength(2000) permissionNote!: string;
  @IsBoolean() authorized!: boolean;
  @IsOptional() @IsDateString() permissionExpiresAt?: string;
  @IsOptional() @IsInt() @Min(0) @Max(100000000) feeCents?: number;
  @IsString() @MaxLength(1000) costNote!: string;
}
export class UpdateResearchSourceDto {
  @IsInt() @Min(0) revision!: number;
  @IsBoolean() enabled!: boolean;
  @IsBoolean() authorized!: boolean;
  @IsIn(['UNVERIFIED','REFERENCE','OWNED']) rights!: string;
  @IsString() @MaxLength(2000) permissionNote!: string;
  @IsOptional() @IsDateString() permissionExpiresAt?: string | null;
  @IsOptional() @IsInt() @Min(0) @Max(100000000) feeCents?: number | null;
  @IsString() @MaxLength(1000) costNote!: string;
}
export class ResearchObservationDto {
  @IsString() @MaxLength(200) externalId!: string;
  @IsString() @MaxLength(280) title!: string;
  @IsOptional() @IsUrl({ protocols: ['https'], require_protocol: true, disallow_auth: true }) @MaxLength(2048) url?: string;
  @IsString() @MaxLength(120) author!: string;
  @IsString() @MaxLength(120) topic!: string;
  @IsIn(['reel','video','carousel','image','story','text','article']) format!: string;
  @IsString() @MaxLength(12000) evidenceText!: string;
  @IsOptional() @IsDateString() publishedAt?: string;
  @IsDateString() measuredAt!: string;
  @IsInt() @Min(0) @Max(87600) windowHours!: number;
  @IsOptional() @IsNumber({ allowNaN: false, allowInfinity: false }) @Min(0) @Max(1e12) views?: number;
  @IsOptional() @IsNumber({ allowNaN: false, allowInfinity: false }) @Min(0) @Max(86400) durationSeconds?: number;
  @IsBoolean() measurementReliable!: boolean;
}
export class ImportResearchObservationsDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => ResearchObservationDto)
  items!: ResearchObservationDto[];
}
export class CreateResearchIdeaDto {
  @IsString() @MaxLength(200) title!: string;
  @IsString() @MaxLength(120) topic!: string;
  @IsString() @MaxLength(500) hook!: string;
  @IsString() @MaxLength(3000) angle!: string;
  @IsString() @MaxLength(120) pillar!: string;
  @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) observationIds!: string[];
}
export class UpdateResearchIdeaDto {
  @IsOptional() @IsString() @MaxLength(1000) note?: string;
  @IsInt() @Min(0) revision!: number;
  @IsIn(['CANDIDATE','SELECTED','DISMISSED']) status!: string;
}
class StrategyEventDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/) date!: string;
  @IsString() @MaxLength(120) title!: string;
}
export class StrategySettingsDto {
  @IsOptional() @IsArray() @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => StrategyEventDto) events?: StrategyEventDto[];
  @IsIn(['reach','views','engagement','clicks','leads','orders']) metric!: string;
  @IsOptional() @IsNumber({ allowNaN: false, allowInfinity: false }) @Min(0) @Max(1e12) target?: number | null;
  @IsInt() @Min(0) revision!: number;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(12) @IsString({ each: true }) @MaxLength(120, { each: true }) pillars!: string[];
  @IsString() @MaxLength(2000) goal!: string;
  @IsString() @MaxLength(4000) seasonality!: string;
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) localTime!: string;
  @IsOptional() @IsInt() @Min(0) @Max(1e9) weeklyBudgetCents?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(1e8) estimatedPieceCostCents?: number | null;
  @IsBoolean() strictBudget!: boolean;
  @IsOptional() @IsString() @MaxLength(100) campaignId?: string | null;
}
export class GenerateStrategyDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/) startDate!: string;
  @IsInt() @Min(0) revision!: number;
}
export class UpdateStrategySlotDto {
  @IsBoolean() autoManaged!: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(1e8) estimatedCostCents?: number | null;
  @IsInt() @Min(0) revision!: number;
  @IsString() @MaxLength(280) title!: string;
  @IsString() @MaxLength(4000) hypothesis!: string;
  @IsString() @MaxLength(120) pillar!: string;
  @IsIn(['PLANNED','APPROVED','DISMISSED']) status!: string;
  @IsBoolean() pinned!: boolean;
}

export class EditResearchIdeaDto extends CreateResearchIdeaDto {
  @IsInt() @Min(0) revision!: number;
}
