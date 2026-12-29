import {
  Equals,
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class CommerceValueDto {
  @IsObject() data!: Record<string, unknown>;
}
export class CommerceEditDto extends CommerceValueDto {
  @IsInt() @Min(1) revision!: number;
}
export class InteractionStatusDto {
  @IsIn(['OPEN', 'DONE', 'IGNORED']) status!: string;
}
export class PageStatusDto {
  @IsIn(['DRAFT', 'PUBLISHED', 'ARCHIVED']) status!: string;
  @IsInt() @Min(1) revision!: number;
}
export class ExperimentStatusDto {
  @IsIn(['DRAFT', 'RUNNING', 'PAUSED', 'DONE']) status!: string;
  @IsInt() @Min(1) revision!: number;
}
export class SalesImportDto {
  @IsString() @MaxLength(80) source!: string;
  @IsIn(['csv', 'json']) format!: 'csv' | 'json';
  @IsOptional() @IsString() @MaxLength(2000000) csv?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(5000) rows?: unknown[];
}
export class PortalLinkDto {
  // A portal capability link must carry a human label (audit L7).
  @IsString() @MinLength(1) @MaxLength(120) label!: string;
  @IsInt() @Min(1) @Max(90) expiresInDays!: number;
}
export class PublicSubmitDto {
  @IsObject() fields!: Record<string, unknown>;
  @IsBoolean() consent!: boolean;
  @IsBoolean() trackingConsent!: boolean;
  @IsOptional() @IsString() @MaxLength(120) visitorKey?: string;
  @IsOptional() @IsObject() utm?: Record<string, unknown>;
}
export class PublicViewDto {
  @IsBoolean() trackingConsent!: boolean;
  @IsOptional() @IsString() @MaxLength(120) visitorKey?: string;
  @IsOptional() @IsObject() utm?: Record<string, unknown>;
}

// Double opt-in de lead de página pública (decisão 2026-12-28): o token vem
// do link enviado ao e-mail do lead; o reenvio pede só o e-mail e responde
// sempre de forma genérica (sem enumerar leads).
export class PublicOptInConfirmDto {
  @IsString() @MinLength(10) @MaxLength(200) token!: string;
}
export class PublicOptInResendDto {
  @IsString() @MaxLength(200) email!: string;
}

export class ConsentLinkDto {
  @IsString() @MinLength(1) @MaxLength(100) contactId!: string;
  @Equals(true) identityVerified!: boolean;
}
export class RefineIntentDto {
  @IsString() @MinLength(1) @MaxLength(100) provider!: string;
  @IsString() @MinLength(1) @MaxLength(40) version!: string;
  @IsString() @MinLength(1) @MaxLength(160) model!: string;
  @Equals(true) authorizeCost!: boolean;
}
