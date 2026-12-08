import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { WebhookRateLimit } from '../common/rate-limit/webhook-rate-limit.decorator';
import { WebhookRateLimitGuard } from '../common/rate-limit/webhook-rate-limit.guard';
import { AbdmCallbackAuthenticationService } from './abdm-callback-authentication.service';
import { AbdmCallbackService } from './abdm-callback.service';
import { AbdmEnvironmentService } from './abdm-environment.service';
import { ApiPublicTag } from '../common/swagger/swagger-api.decorators';

@ApiPublicTag('Webhooks')
@Controller('api/v3/hip/token')
export class AbdmCallbackController {
  constructor(
    private readonly callbackAuthenticationService: AbdmCallbackAuthenticationService,
    private readonly callbackService: AbdmCallbackService,
    private readonly environmentService: AbdmEnvironmentService,
  ) {}

  @Post('on-generate-token')
  @HttpCode(HttpStatus.OK)
  @UseGuards(WebhookRateLimitGuard)
  @WebhookRateLimit('abdm')
  async onGenerateToken(
    @Body() body: unknown,
    @Headers('authorization') authorization?: string,
    @Headers('x-abdm-callback-secret') callbackSecret?: string,
    @Headers('x-hip-id') hipId?: string,
  ) {
    await this.callbackAuthenticationService.assertCallbackAuthenticated({
      authorization,
    });

    const expectedSecret = this.environmentService.getCallbackSecret();

    if (expectedSecret && callbackSecret !== expectedSecret) {
      throw new UnauthorizedException('Invalid ABDM callback secret');
    }

    return this.callbackService.handleGenerateTokenCallback(body, { hipId });
  }
}
