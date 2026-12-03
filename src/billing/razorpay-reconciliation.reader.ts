import {
  PaymentEntity,
  PaymentLinkEntity,
  RefundEntity,
} from './razorpay-provider.types';
import type { RazorpayMerchantContext } from './razorpay-merchant.types';

/**
 * Read-only Razorpay surface for future payment/refund reconciliation.
 * Must not expose payment-link creation, refunds, or other mutating APIs.
 */
export interface RazorpayReconciliationReader {
  fetchPaymentLink(
    paymentLinkId: string,
    merchant?: RazorpayMerchantContext,
  ): Promise<PaymentLinkEntity>;
  fetchPayment(
    paymentId: string,
    merchant?: RazorpayMerchantContext,
  ): Promise<PaymentEntity>;
  fetchRefund(
    providerPaymentId: string,
    providerRefundId: string,
    merchant?: RazorpayMerchantContext,
  ): Promise<RefundEntity>;
  listPaymentLinksByReferenceId(
    referenceId: string,
    merchant?: RazorpayMerchantContext,
  ): Promise<PaymentLinkEntity[]>;
  listRefundsForPayment(
    providerPaymentId: string,
    merchant?: RazorpayMerchantContext,
  ): Promise<RefundEntity[]>;
}

export const RAZORPAY_RECONCILIATION_READER = Symbol(
  'RAZORPAY_RECONCILIATION_READER',
);
