import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsDateString, IsInt, IsNotEmpty, IsOptional, IsString, IsUrl, Max, MaxLength, Matches, Min, ValidateNested } from 'class-validator';

class BrandProductDto {
  @IsString() @IsNotEmpty() @MaxLength(120) name!: string;
  @IsString() @MaxLength(2000) description!: string;
  @IsOptional() @IsInt() @Min(0) @Max(999999999) priceCents?: number;
  @IsOptional() @IsUrl({ protocols: ['https'], require_protocol: true, disallow_auth: true }) @MaxLength(2048) url?: string;
  @IsOptional() @IsDateString() @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/, { message: 'Informe data e hora com fuso explícito.' }) validUntil?: string;
  @IsBoolean() active!: boolean;
  @IsBoolean() confirmed!: boolean;
}
class BrandReferenceDto {
  @IsString() @IsNotEmpty() @MaxLength(160) title!: string;
  @IsUrl({ protocols: ['https'], require_protocol: true, disallow_auth: true }) @MaxLength(2048) url!: string;
  @IsString() @MaxLength(2000) notes!: string;
}
export class UpdateBusinessProfileDto {
  @IsInt() @Min(0) @Max(2147483647) revision!: number;
  @IsString() @MaxLength(4000) audience!: string;
  @IsString() @MaxLength(4000) positioning!: string;
  @IsString() @MaxLength(2000) callToAction!: string;
  @IsString() @MaxLength(6000) restrictions!: string;
  @IsArray() @ArrayMaxSize(40) @ValidateNested({ each: true }) @Type(() => BrandProductDto)
  products!: BrandProductDto[];
  @IsArray() @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => BrandReferenceDto)
  references!: BrandReferenceDto[];
}
