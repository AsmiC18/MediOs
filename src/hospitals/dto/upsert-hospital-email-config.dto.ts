import { IsBoolean, IsEmail, IsOptional, IsString, MaxLength } from 'class-validator';

export class UpsertHospitalEmailConfigDto {
  @IsString()
  @MaxLength(120)
  fromName!: string;

  @IsEmail()
  @MaxLength(254)
  fromEmail!: string;

  @IsOptional()
  @IsString()
  @MaxLength(512)
  resendApiKey?: string | null;

  @IsBoolean()
  enabled!: boolean;
}