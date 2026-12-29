import { IsString, MaxLength, MinLength } from 'class-validator';

/** Body of POST /user/change-org (audit D-15: was an untyped @Body('id')). */
export class ChangeOrgDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  id: string;
}
