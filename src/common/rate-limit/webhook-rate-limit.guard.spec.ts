import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RateLimitExceededException } from './rate-limit-exceeded.exception';
import { WebhookRateLimitGuard } from './webhook-rate-limit.guard';
import { WebhookRateLimitService } from './webhook-rate-limit.service';

function mockExecutionContext(ip: string): ExecutionContext {
  const handler = function handler() {};
  const controller = class MockController {};
  return {
    switchToHttp: () => ({
      getRequest: () => ({ ip, headers: {} }),
    }),
    getHandler: () => handler,
    getClass: () => controller,
  } as ExecutionContext;
}

describe('WebhookRateLimitGuard (unit)', () => {
  let guard: WebhookRateLimitGuard;
  let reflector: Reflector;
  let webhookRateLimitService: {
    recordIngress: jest.Mock;
  };

  beforeEach(() => {
    reflector = new Reflector();
    webhookRateLimitService = {
      recordIngress: jest.fn().mockResolvedValue(undefined),
    };
    guard = new WebhookRateLimitGuard(
      reflector,
      webhookRateLimitService as unknown as WebhookRateLimitService,
    );
  });

  it('allows the request when no webhook provider metadata is set', async () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(undefined);

    await expect(guard.canActivate(mockExecutionContext('1.2.3.4'))).resolves.toBe(
      true,
    );
    expect(webhookRateLimitService.recordIngress).not.toHaveBeenCalled();
  });

  it('records ingress for the configured provider and client IP', async () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue('razorpay');

    await expect(guard.canActivate(mockExecutionContext('203.0.113.9'))).resolves.toBe(
      true,
    );
    expect(webhookRateLimitService.recordIngress).toHaveBeenCalledWith(
      'razorpay',
      '203.0.113.9',
      undefined,
    );
  });

  it('propagates rate limit exceeded from the webhook rate limit service', async () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue('abdm');
    webhookRateLimitService.recordIngress.mockRejectedValue(
      new RateLimitExceededException('Too many webhook requests. Please try again later.', 42),
    );

    await expect(guard.canActivate(mockExecutionContext('198.51.100.1'))).rejects.toBeInstanceOf(
      RateLimitExceededException,
    );
  });
});
