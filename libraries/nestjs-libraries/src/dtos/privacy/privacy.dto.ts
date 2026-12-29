import { ArrayMaxSize, IsArray, IsIn, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

export class ConsentRecordDto {
  @IsIn(['TERMOS', 'PRIVACIDADE', 'MARKETING', 'RASTREAMENTO']) purpose!: string;
  @IsIn(['GRANTED', 'REVOKED']) status!: string;
  @IsOptional() @IsString() @MaxLength(40) source?: string;
}

export class ErasureRequestDto {
  @IsIn(['CONTA', 'ORGANIZACAO']) scope!: 'CONTA' | 'ORGANIZACAO';
  @IsString() @MaxLength(20) confirmation!: string;
  @IsOptional() @IsString() @MaxLength(200) password?: string;
  @IsOptional() @IsString() @MaxLength(320) emailConfirmation?: string;
}

export class TombstoneReapplyDto {
  @IsArray() @ArrayMaxSize(10000) @IsObject({ each: true })
  tombstones!: Array<{ subjectType: 'USER' | 'ORGANIZATION'; subjectHash: string; deletedAt?: string }>;
}
