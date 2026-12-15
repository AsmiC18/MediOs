import { IsUUID, ValidateIf } from 'class-validator';

export class LinkResourceStaffDto {
  @ValidateIf((_, value) => value !== null)
  @IsUUID()
  userId!: string | null;
}
