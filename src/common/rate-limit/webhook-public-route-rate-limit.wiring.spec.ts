import { GUARDS_METADATA } from '@nestjs/common/constants';
import { AbdmCallbackController } from '../../abdm/abdm-callback.controller';
import { RazorpayWebhookController } from '../../billing/razorpay-webhook.controller';
import { WEBHOOK_RATE_LIMIT_PROVIDER_KEY } from './webhook-rate-limit.decorator';
import { WebhookRateLimitGuard } from './webhook-rate-limit.guard';

describe('Webhook public route rate limit wiring', () => {
  it('applies WebhookRateLimitGuard and razorpay provider on Razorpay POST handler', () => {
    const handler = RazorpayWebhookController.prototype.handlePlatformWebhook;
    const guards = Reflect.getMetadata(GUARDS_METADATA, handler) as unknown[];
    const provider = Reflect.getMetadata(WEBHOOK_RATE_LIMIT_PROVIDER_KEY, handler);

    expect(guards).toEqual(expect.arrayContaining([WebhookRateLimitGuard]));
    expect(provider).toBe('razorpay');
  });

  it('applies WebhookRateLimitGuard and razorpay provider on hospital Razorpay POST handler', () => {
    const handler = RazorpayWebhookController.prototype.handleHospitalWebhook;
    const guards = Reflect.getMetadata(GUARDS_METADATA, handler) as unknown[];
    const provider = Reflect.getMetadata(WEBHOOK_RATE_LIMIT_PROVIDER_KEY, handler);

    expect(guards).toEqual(expect.arrayContaining([WebhookRateLimitGuard]));
    expect(provider).toBe('razorpay');
  });

  it('applies WebhookRateLimitGuard and abdm provider on ABDM callback POST handler', () => {
    const handler = AbdmCallbackController.prototype.onGenerateToken;
    const guards = Reflect.getMetadata(GUARDS_METADATA, handler) as unknown[];
    const provider = Reflect.getMetadata(WEBHOOK_RATE_LIMIT_PROVIDER_KEY, handler);

    expect(guards).toEqual(expect.arrayContaining([WebhookRateLimitGuard]));
    expect(provider).toBe('abdm');
  });
});
