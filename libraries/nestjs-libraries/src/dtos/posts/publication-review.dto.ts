import { IsInt, Min, Max, IsIn, IsNotEmpty, IsOptional, IsString, IsUrl, MaxLength } from 'class-validator';
export class ReconcilePublicationDto {
  @IsIn(['published','not-published']) outcome!: 'published' | 'not-published';
  @IsString() @IsNotEmpty() @MaxLength(2000) note!: string;
  @IsOptional() @IsString() @MaxLength(500) remoteId?: string;
  @IsOptional() @IsUrl({ protocols: ['https'], require_protocol: true, disallow_auth: true }) @MaxLength(2048) remoteUrl?: string;
}

export class RestorePostVersionDto {
  @IsInt() @Min(0) @Max(2147483647) revision!: number;
}

export class ApprovePostRevisionDto {
  // B2: the reviewer must name the revision they saw; approving whatever
  // revision is current at request time is no longer accepted.
  @IsInt() @Min(0) @Max(2147483647) revision!: number;
}
