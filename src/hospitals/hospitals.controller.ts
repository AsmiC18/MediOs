import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Request,
  UseGuards,
} from '@nestjs/common';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { CreateBranchDto } from './dto/create-branch.dto';
import { UpdateBranchDto } from './dto/update-branch.dto';
import { UpdateHospitalDto } from './dto/update-hospital.dto';
import { UpsertHospitalRazorpayConfigDto } from '../billing/dto/upsert-hospital-razorpay-config.dto';
import { HospitalRazorpayConfigService } from '../billing/hospital-razorpay-config.service';
import { UpsertHospitalEmailConfigDto } from './dto/upsert-hospital-email-config.dto';
import { HospitalEmailConfigService } from './hospital-email-config.service';
import { HospitalsService, TenantAdminUser } from './hospitals.service';
import { ApiStaffController } from '../common/swagger/swagger-api.decorators';

@ApiStaffController('Hospitals & Branches')
@Controller()
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class HospitalsController {
  constructor(
    private readonly hospitalsService: HospitalsService,
    private readonly hospitalEmailConfigService: HospitalEmailConfigService,
    private readonly hospitalRazorpayConfigService: HospitalRazorpayConfigService,
  ) {}

  @Get('hospitals/me')
  @RequirePermissions('hospitals:read')
  getMyHospital(@Request() req: { user: TenantAdminUser }) {
    return this.hospitalsService.getMyHospital(req.user);
  }

  @Get('hospitals/:id')
  @RequirePermissions('hospitals:read')
  getHospital(@Request() req: { user: TenantAdminUser }, @Param('id') id: string) {
    return this.hospitalsService.getHospital(req.user, id);
  }

  @Patch('hospitals/me')
  @RequirePermissions('hospitals:manage')
  updateMyHospital(
    @Request() req: { user: TenantAdminUser },
    @Body() dto: UpdateHospitalDto,
  ) {
    return this.hospitalsService.updateMyHospital(req.user, dto);
  }

  @Patch('hospitals/:id')
  @RequirePermissions('hospitals:manage')
  updateHospital(
    @Request() req: { user: TenantAdminUser },
    @Param('id') id: string,
    @Body() dto: UpdateHospitalDto,
  ) {
    return this.hospitalsService.updateHospital(req.user, id, dto);
  }

  @Get('hospitals/:id/email-config')
  @RequirePermissions('hospitals:read')
  getHospitalEmailConfig(
    @Request() req: { user: TenantAdminUser },
    @Param('id') id: string,
  ) {
    return this.hospitalEmailConfigService.getForHospital(req.user, id);
  }

  @Get('hospitals/me/email-config')
  @RequirePermissions('hospitals:read')
  getMyHospitalEmailConfig(@Request() req: { user: TenantAdminUser }) {
    return this.hospitalEmailConfigService.getForHospital(
      req.user,
      req.user.hospitalId,
    );
  }

  @Put('hospitals/:id/email-config')
  @RequirePermissions('hospitals:manage')
  upsertHospitalEmailConfig(
    @Request() req: { user: TenantAdminUser },
    @Param('id') id: string,
    @Body() dto: UpsertHospitalEmailConfigDto,
  ) {
    return this.hospitalEmailConfigService.upsertForHospital(
      req.user,
      id,
      dto,
    );
  }

  @Put('hospitals/me/email-config')
  @RequirePermissions('hospitals:manage')
  upsertMyHospitalEmailConfig(
    @Request() req: { user: TenantAdminUser },
    @Body() dto: UpsertHospitalEmailConfigDto,
  ) {
    return this.hospitalEmailConfigService.upsertForHospital(
      req.user,
      req.user.hospitalId,
      dto,
    );
  }

  @Get('hospitals/me/razorpay-config')
  @RequirePermissions('hospitals:read')
  getMyHospitalRazorpayConfig(@Request() req: { user: TenantAdminUser }) {
    return this.hospitalRazorpayConfigService.getForHospital(
      req.user,
      req.user.hospitalId,
    );
  }

  @Get('hospitals/:id/razorpay-config')
  @RequirePermissions('hospitals:read')
  getHospitalRazorpayConfig(
    @Request() req: { user: TenantAdminUser },
    @Param('id') id: string,
  ) {
    return this.hospitalRazorpayConfigService.getForHospital(req.user, id);
  }

  @Put('hospitals/me/razorpay-config')
  @RequirePermissions('hospitals:razorpay:manage')
  upsertMyHospitalRazorpayConfig(
    @Request() req: { user: TenantAdminUser },
    @Body() dto: UpsertHospitalRazorpayConfigDto,
  ) {
    return this.hospitalRazorpayConfigService.upsertForHospital(
      req.user,
      req.user.hospitalId,
      dto,
    );
  }

  @Put('hospitals/:id/razorpay-config')
  @RequirePermissions('hospitals:razorpay:manage')
  upsertHospitalRazorpayConfig(
    @Request() req: { user: TenantAdminUser },
    @Param('id') id: string,
    @Body() dto: UpsertHospitalRazorpayConfigDto,
  ) {
    return this.hospitalRazorpayConfigService.upsertForHospital(
      req.user,
      id,
      dto,
    );
  }

  @Post('hospitals/me/razorpay-config/rotate-webhook-token')
  @RequirePermissions('hospitals:razorpay:manage')
  rotateMyHospitalRazorpayWebhookToken(@Request() req: { user: TenantAdminUser }) {
    return this.hospitalRazorpayConfigService.rotateWebhookRouteToken(
      req.user,
      req.user.hospitalId,
    );
  }

  @Post('hospitals/:id/razorpay-config/rotate-webhook-token')
  @RequirePermissions('hospitals:razorpay:manage')
  rotateHospitalRazorpayWebhookToken(
    @Request() req: { user: TenantAdminUser },
    @Param('id') id: string,
  ) {
    return this.hospitalRazorpayConfigService.rotateWebhookRouteToken(
      req.user,
      id,
    );
  }

  @Get('branches')
  @RequirePermissions('branches:read')
  listBranches(@Request() req: { user: TenantAdminUser }) {
    return this.hospitalsService.listBranches(req.user);
  }

  @Get('branches/:id')
  @RequirePermissions('branches:read')
  getBranch(@Request() req: { user: TenantAdminUser }, @Param('id') id: string) {
    return this.hospitalsService.getBranch(req.user, id);
  }

  @Post('branches')
  @RequirePermissions('branches:manage')
  createBranch(@Request() req: { user: TenantAdminUser }, @Body() dto: CreateBranchDto) {
    return this.hospitalsService.createBranch(req.user, dto);
  }

  @Patch('branches/:id')
  @RequirePermissions('branches:manage')
  updateBranch(
    @Request() req: { user: TenantAdminUser },
    @Param('id') id: string,
    @Body() dto: UpdateBranchDto,
  ) {
    return this.hospitalsService.updateBranch(req.user, id, dto);
  }
}
