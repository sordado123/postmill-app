import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsObject, IsOptional, IsString, MaxLength, MinLength, Min, Equals } from 'class-validator';
import { productionFormats } from '@postmill-ai/helpers/organicat/production';
export class ProductionValueDto { @IsObject() data!: Record<string, unknown>; }
export class ProductionEditDto extends ProductionValueDto { @IsInt() @Min(1) revision!: number; }
export class ProductionAssetDto extends ProductionValueDto { @IsInt() @Min(0) revision!: number; }
export class ProductionBatchDto {
  @IsString() @MaxLength(100) key!: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(30) @IsObject({ each: true }) items!: Record<string, unknown>[];
  @IsOptional() @IsString() @MaxLength(100) slotId?: string;
}
export class ProductionBuildDto {
  @IsInt() @Min(1) revision!: number;
  @IsIn(productionFormats) format!: typeof productionFormats[number];
}
export class ProductionStatusDto {
  @IsInt() @Min(1) revision!: number;
  @IsIn(['PAUSED', 'DRAFT']) status!: 'PAUSED' | 'DRAFT';
}
export class ProductionSpeechDto {
  @IsInt() @Min(1) revision!: number;
  @IsString() @MaxLength(100) sceneId!: string;
  @Equals(true) acceptProviderCost!: boolean;
}
export class ProductionApprovalDto { @Equals(true) reviewed!: boolean; @IsString() @MaxLength(64) fingerprint!: string; }
export class ProductionTaskResetDto {
  @IsString() @MinLength(10) @MaxLength(1500) note!: string;
  @Equals(true) checkedProviderAndFiles!: boolean;
}
