import {
  Controller,
  Headers,
  Param,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { WebhookRateLimit } from '../common/rate-limit/webhook-rate-limit.decorator';
import { WebhookRateLimitGuard } from '../common/rate-limit/webhook-rate-limit.guard';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { HospitalRazorpayConfigService } from './hospital-razorpay-config.service';
import { PaymentsService } from './payments.service';
import { ApiPublicTag } from '../common/swagger/swagger-api.decorators';

@ApiPublicTag('Webhooks')
@Controller('webhooks')
export class RazorpayWebhookController {
  constructor(
    private readonly paymentsService: PaymentsService,
    private readonly hospitalRazorpayConfigService: HospitalRazorpayConfigService,
  ) {}

  @Post('razorpay')
  @UseGuards(WebhookRateLimitGuard)
  @WebhookRateLimit('razorpay')
  async handlePlatformWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-razorpay-signature') signature?: string,
  ) {
    const rawBody = req.rawBody;

    if (!rawBody) {
      throw new UnauthorizedException('Missing raw webhook body');
    }

    return this.paymentsService.handleRazorpayWebhook(rawBody, signature);
  }

  @Post('razorpay/:routeToken')
  @UseGuards(WebhookRateLimitGuard)
  @WebhookRateLimit('razorpay')
  async handleHospitalWebhook(
    @Param('routeToken') routeToken: string,
    @Req() req: RawBodyRequest<Request> & {
      webhookRateLimitRouteToken?: string;
    },
    @Headers('x-razorpay-signature') signature?: string,
  ) {
    const rawBody = req.rawBody;

    if (!rawBody) {
      throw new UnauthorizedException('Missing raw webhook body');
    }

    req.webhookRateLimitRouteToken = routeToken;

    const hospitalId =
      await this.hospitalRazorpayConfigService.resolveHospitalIdByRouteToken(
        routeToken,
      );
    this.hospitalRazorpayConfigService.assertRouteTokenResolved(hospitalId);

    const valid =
      await this.hospitalRazorpayConfigService.verifyHospitalWebhookSignature(
        hospitalId,
        rawBody,
        signature,
      );
    if (!valid) {
      throw new UnauthorizedException('Invalid Razorpay webhook signature');
    }

    return this.paymentsService.handleRazorpayWebhook(rawBody, signature, {
      hospitalId,
      skipSignatureVerify: true,
    });
  }
}