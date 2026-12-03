import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { CommonModule } from '../common/common.module';
import { RazorpayMerchantModule } from '../billing/razorpay-merchant.module';
import { HospitalEmailConfigService } from './hospital-email-config.service';
import { HospitalsController } from './hospitals.controller';
import { HospitalsService } from './hospitals.service';

@Module({
  imports: [CommonModule, AuthModule, AuditModule, RazorpayMerchantModule],
  controllers: [HospitalsController],
  providers: [HospitalsService, HospitalEmailConfigService],
  exports: [HospitalsService, HospitalEmailConfigService],
})
export class HospitalsModule {}
