import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  Validate,
  ValidationArguments,
  ValidatorConstraint,
  ValidatorConstraintInterface,
  ValidateNested,
} from 'class-validator';

@ValidatorConstraint({ name: 'uniqueDispensingPrescriptionItems', async: false })
export class UniqueDispensingPrescriptionItemsConstraint
  implements ValidatorConstraintInterface
{
  validate(items: DispensingItemDto[] | undefined): boolean {
    if (!Array.isArray(items)) {
      return true;
    }

    const ids = items
      .map((item) => item?.prescriptionItemId)
      .filter((id): id is string => typeof id === 'string' && id.length > 0);

    return new Set(ids).size === ids.length;
  }

  defaultMessage(_args: ValidationArguments): string {
    return 'Duplicate prescriptionItemId entries are not allowed';
  }
}

export class DispensingItemDto {
  @IsUUID()
  prescriptionItemId: string;

  @IsUUID()
  productId: string;

  @IsUUID()
  @IsOptional()
  prescribedProductId?: string;

  @IsString()
  @IsOptional()
  substitutionReason?: string;

  @IsUUID()
  @IsOptional()
  batchId?: string;

  @IsInt()
  @Min(1)
  @Type(() => Number)
  quantity: number;
}

export class CreateDispensingDto {
  @IsUUID()
  patientId: string;

  @IsUUID()
  prescriptionId: string;

  @IsUUID()
  @IsOptional()
  branchId?: string;

  @IsArray()
  @ArrayMinSize(1)
  @Validate(UniqueDispensingPrescriptionItemsConstraint)
  @ValidateNested({ each: true })
  @Type(() => DispensingItemDto)
  items: DispensingItemDto[];
}

export class DispensingQueryDto {
  @IsUUID()
  @IsOptional()
  patientId?: string;

  @IsUUID()
  @IsOptional()
  prescriptionId?: string;
}
