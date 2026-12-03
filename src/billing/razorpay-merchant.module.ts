import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { CommonModule } from '../common/common.module';
import { HospitalRazorpayConfigService } from './hospital-razorpay-config.service';
import { RazorpayMerchantResolver } from './razorpay-merchant.resolver';

@Module({
  imports: [CommonModule, AuditModule],
  providers: [HospitalRazorpayConfigService, RazorpayMerchantResolver],
  exports: [HospitalRazorpayConfigService, RazorpayMerchantResolver],
})
export class RazorpayMerchantModule {}