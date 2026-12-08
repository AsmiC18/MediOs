import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import {
  CreateDispensingDto,
  DispensingQueryDto,
} from './dto/create-dispensing.dto';
import { PharmacyService } from './pharmacy.service';
import { FeatureGuard } from '../plans/feature.guard';
import { RequireFeature } from '../plans/require-feature.decorator';
import { FeatureKey } from '../plans/feature-keys';
import { ApiStaffController } from '../common/swagger/swagger-api.decorators';

@ApiStaffController('Pharmacy')
@Controller('pharmacy/dispensings')
@UseGuards(JwtAuthGuard, PermissionsGuard, FeatureGuard)
@RequireFeature(FeatureKey.PHARMACY)
export class PharmacyDispensingController {
  constructor(private readonly pharmacyService: PharmacyService) {}

  @Post()
  @RequirePermissions('pharmacy:manage')
  createDispensing(@Request() req: any, @Body() dto: CreateDispensingDto) {
    return this.pharmacyService.createDispensing(req.user, dto);
  }

  @Get()
  @RequirePermissions('pharmacy:read')
  listDispensings(@Request() req: any, @Query() query: DispensingQueryDto) {
    return this.pharmacyService.listDispensings(req.user, query);
  }

  @Get(':id')
  @RequirePermissions('pharmacy:read')
  getDispensing(@Request() req: any, @Param('id') id: string) {
    return this.pharmacyService.getDispensing(req.user, id);
  }

  @Post(':id/cancel')
  @RequirePermissions('pharmacy:manage')
  cancelDispensing(@Request() req: any, @Param('id') id: string) {
    return this.pharmacyService.cancelDispensing(req.user, id);
  }
}
