import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export class BillingSubscribeDto {
  @IsIn(['MONTHLY', 'YEARLY'])
  period: 'MONTHLY' | 'YEARLY';

  @IsIn(['STARTER', 'PRO', 'TEAM', 'AGENCY'])
  billing: 'STARTER' | 'PRO' | 'TEAM' | 'AGENCY';

  // Optional analytics/attribution fields the frontend always sends (utm string from
  // useUtmUrl, dub click id, datafast cookies). Declare them so the global
  // forbidNonWhitelisted pipe doesn't 400 the subscribe request.
  // Payer identity for providers that require it to create a customer
  // (Asaas: name + CPF/CNPJ). Validated server-side; the document is
  // forwarded to the provider and never persisted by Organicat.
  @IsOptional()
  @IsString()
  @MaxLength(200)
  payerName: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  taxId: string;

  @IsOptional()
  @IsString()
  @MaxLength(512)
  utm: string;

  @IsOptional()
  @IsString()
  @MaxLength(512)
  dub: string;

  @IsOptional()
  @IsString()
  @MaxLength(512)
  datafast_session_id: string;

  @IsOptional()
  @IsString()
  @MaxLength(512)
  datafast_visitor_id: string;
}
