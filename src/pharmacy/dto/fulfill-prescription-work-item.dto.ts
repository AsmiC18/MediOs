import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsOptional,
  IsUUID,
  Validate,
  ValidateNested,
} from 'class-validator';
import {
  DispensingItemDto,
  UniqueDispensingPrescriptionItemsConstraint,
} from './create-dispensing.dto';

export class FulfillPrescriptionWorkItemDto {
  @IsArray()
  @ArrayMinSize(1)
  @Validate(UniqueDispensingPrescriptionItemsConstraint)
  @ValidateNested({ each: true })
  @Type(() => DispensingItemDto)
  items!: DispensingItemDto[];

  @IsUUID()
  @IsOptional()
  branchId?: string;
}
