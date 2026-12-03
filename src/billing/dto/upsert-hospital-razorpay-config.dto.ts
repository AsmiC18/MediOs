import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class UpsertHospitalRazorpayConfigDto {
  @IsBoolean()
  enabled!: boolean;

  @IsString()
  @MinLength(4)
  @MaxLength(64)
  keyId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  keySecret?: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  webhookSecret?: string;
}