import {
  PaymentProvider,
  PaymentStatus,
  Prisma,
  RazorpayMerchantScope,
} from '@prisma/client';
import { createMockInvoiceSplitPayerService } from './invoice-split-payer.test-util';
import { HospitalRazorpayConfigService } from './hospital-razorpay-config.service';
import { PaymentsService } from './payments.service';
import { RefundsService } from './refunds.service';
import { createMockRazorpayMerchantResolver } from './razorpay-merchant.test-util';

describe('Razorpay hospital webhook routing', () => {
  const hospitalA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const hospitalB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const paymentId = 'payment-shared-ref';

  function signedBody(body: object, secret: string) {
    const rawBody = Buffer.from(JSON.stringify(body), 'utf8');
    const signature = require('crypto')
      .createHmac('sha256', secret)
      .update(rawBody)
      .digest('hex');
    return { rawBody, signature };
  }

  it('platform URL ignores hospital-scoped payments', async () => {
    process.env.RAZORPAY_WEBHOOK_SECRET = 'whsec_platform';
    const payment = {
      id: paymentId,
      hospitalId: hospitalA,
      branchId: null,
      invoiceId: 'inv',
      status: PaymentStatus.PENDING,
      amount: new Prisma.Decimal(100),
      currency: 'INR',
      provider: PaymentProvider.RAZORPAY,
      merchantScope: RazorpayMerchantScope.HOSPITAL,
      razorpayKeyId: 'rzp_hosp',
      providerPaymentLinkId: 'plink_1',
      providerPaymentId: 'pay_1',
      providerOrderId: null,
    };
    const prisma = {
      $transaction: jest.fn(async (fn) => fn(prisma)),
      payment: {
        findFirst: jest.fn().mockResolvedValue(payment),
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      invoice: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'inv',
          hospitalId: hospitalA,
          currency: 'INR',
          totalAmount: new Prisma.Decimal(100),
        }),
      },
      paymentWebhookEvent: { create: jest.fn() },
      paymentCheckoutIntent: { findFirst: jest.fn(), update: jest.fn() },
    };
    const splitPayer = createMockInvoiceSplitPayerService();
    const merchantResolver = createMockRazorpayMerchantResolver();
    const refundsService = new RefundsService(
      prisma as never,
      { log: jest.fn() } as never,
      {} as never,
      merchantResolver as never,
      splitPayer,
    );
    const paymentsService = new PaymentsService(
      prisma as never,
      { log: jest.fn() } as never,
      {} as never,
      merchantResolver as never,
      refundsService,
      splitPayer,
    );

    const body = {
      id: 'evt_hosp_1',
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_1',
            amount: 10000,
            currency: 'INR',
            order_id: 'ord_1',
          },
        },
      },
    };
  const { rawBody, signature } = signedBody(body, 'whsec_platform');
    const result = await paymentsService.handleRazorpayWebhook(rawBody, signature);
    expect(result).toEqual({ processed: false, reason: 'payment_not_found' });
    expect(prisma.paymentWebhookEvent.create).not.toHaveBeenCalled();
  });

  it('hospital route scopes lookup to that hospital', async () => {
    const paymentA = {
      id: paymentId,
      hospitalId: hospitalA,
      branchId: null,
      invoiceId: 'inv',
      status: PaymentStatus.PENDING,
      amount: new Prisma.Decimal(100),
      currency: 'INR',
      provider: PaymentProvider.RAZORPAY,
      merchantScope: RazorpayMerchantScope.HOSPITAL,
      razorpayKeyId: 'rzp_hosp',
      providerPaymentLinkId: null,
      providerPaymentId: null,
      providerOrderId: 'ord_a',
    };
    const prisma = {
      $transaction: jest.fn(async (fn) => fn(prisma)),
      payment: {
        findFirst: jest.fn().mockImplementation(({ where }) => {
          if (where.hospitalId === hospitalA && where.id === paymentId) {
            return paymentA;
          }
          if (where.hospitalId === hospitalB) {
            return null;
          }
          return paymentA;
        }),
        findUnique: jest.fn(),
        update: jest.fn().mockResolvedValue({
          ...paymentA,
          status: PaymentStatus.SUCCEEDED,
        }),
      },
      invoice: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'inv',
          hospitalId: hospitalA,
          currency: 'INR',
          totalAmount: new Prisma.Decimal(100),
        }),
      },
      paymentWebhookEvent: { create: jest.fn().mockResolvedValue({}) },
      paymentCheckoutIntent: { findFirst: jest.fn(), update: jest.fn() },
    };
    const splitPayer = createMockInvoiceSplitPayerService();
    const merchantResolver = createMockRazorpayMerchantResolver();
    const refundsService = new RefundsService(
      prisma as never,
      { log: jest.fn() } as never,
      {} as never,
      merchantResolver as never,
      splitPayer,
    );
    const paymentsService = new PaymentsService(
      prisma as never,
      { log: jest.fn() } as never,
      {} as never,
      merchantResolver as never,
      refundsService,
      splitPayer,
    );

    const body = {
      id: 'evt_hosp_2',
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_a',
            amount: 10000,
            currency: 'INR',
            order_id: 'ord_a',
          },
        },
        payment_link: { entity: { reference_id: paymentId } },
      },
    };
    const rawBody = Buffer.from(JSON.stringify(body), 'utf8');

    await paymentsService.handleRazorpayWebhook(rawBody, 'sig', {
      hospitalId: hospitalA,
      skipSignatureVerify: true,
    });

    expect(prisma.payment.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ hospitalId: hospitalA }) }),
    );
  });

  it('rejects webhook payloads without Razorpay event id', async () => {
    process.env.RAZORPAY_WEBHOOK_SECRET = 'whsec_platform';
    const splitPayer = createMockInvoiceSplitPayerService();
    const merchantResolver = createMockRazorpayMerchantResolver();
    const refundsService = new RefundsService(
      {} as never,
      { log: jest.fn() } as never,
      {} as never,
      merchantResolver as never,
      splitPayer,
    );
    const paymentsService = new PaymentsService(
      {} as never,
      { log: jest.fn() } as never,
      {} as never,
      merchantResolver as never,
      refundsService,
      splitPayer,
    );
    const rawBody = Buffer.from(JSON.stringify({ event: 'payment.captured' }), 'utf8');
    const signature = require('crypto')
      .createHmac('sha256', 'whsec_platform')
      .update(rawBody)
      .digest('hex');
    await expect(
      paymentsService.handleRazorpayWebhook(rawBody, signature),
    ).rejects.toThrow('Missing Razorpay webhook event id');
  });
});

describe('HospitalRazorpayConfigService webhook secrets', () => {
  it('verifies against previous webhook secret within grace window', async () => {
    const fieldEncryption = {
      isConfigured: jest.fn().mockReturnValue(true),
      decrypt: jest.fn((v: string) => (v === 'prev' ? 'whsec_prev' : 'whsec_curr')),
    };
    const prisma = {
      hospitalRazorpayConfig: {
        findUnique: jest.fn().mockResolvedValue({
          activeCredential: {
            webhookSecretCiphertext: 'curr',
            previousWebhookSecretCiphertext: 'prev',
            previousWebhookSecretRetiresAt: new Date(Date.now() + 60_000),
          },
        }),
      },
    };
    const svc = new HospitalRazorpayConfigService(
      prisma as never,
      fieldEncryption as never,
      { log: jest.fn() } as never,
    );
    const rawBody = Buffer.from('{}', 'utf8');
    const signature = require('crypto')
      .createHmac('sha256', 'whsec_prev')
      .update(rawBody)
      .digest('hex');
    const ok = await svc.verifyHospitalWebhookSignature('h1', rawBody, signature);
    expect(ok).toBe(true);
  });
});