import { ArrayMaxSize, Equals, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsObject, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
export class PilotValueDto { @IsObject() data!: Record<string, unknown>; }
export class PilotEditDto extends PilotValueDto { @IsInt() @Min(1) revision!: number; }
export class PilotPolicyDto extends PilotValueDto { @IsString() @MaxLength(150) scope!: string; @IsInt() @Min(0) revision!: number; }
export class PilotEnableDto { @IsBoolean() enabled!: boolean; @IsInt() @Min(1) revision!: number; @IsString() @MaxLength(64) fingerprint!: string; @Equals(true) reviewed!: boolean; }
export class PilotQueueDto { @IsIn(['MANUAL', 'VISUAL']) origin!: 'MANUAL' | 'VISUAL'; @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) projectIds!: string[]; }
export class PilotAttestDto {
  @IsString() @MinLength(64) @MaxLength(64) fingerprint!: string;
  @IsString() @MinLength(10) @MaxLength(1500) note!: string;
  @Equals(true) technical!: boolean; @Equals(true) visual!: boolean; @Equals(true) editorial!: boolean; @Equals(true) commercial!: boolean;
}
export class PilotResumeDto { @IsDateString() scheduledAt!: string; }
export class PilotReconcileDto {
  @IsInt() @Min(0) @Max(100000000) cents!: number;
  @IsString() @MinLength(3) @MaxLength(200) receipt!: string;
  @IsString() @MinLength(10) @MaxLength(1500) note!: string;
  @IsBoolean() notCharged!: boolean;
}
export class PilotLearningDto { @IsIn(['48', '168']) window!: string; @IsBoolean() revert!: boolean; }
export class PilotAbandonDto {
  @IsString() @MinLength(10) @MaxLength(1500) note!: string;
  @Equals(true) checked!: boolean;
}
