import { NotFoundException } from '@nestjs/common';
import {
  createTenantIsolationContext,
  staffUser,
} from './tenant-isolation.harness';

describe('Tenant isolation — billing and payments (PostgreSQL)', () => {
  const ctx = createTenantIsolationContext();

  beforeAll(() => ctx.connect());
  afterAll(() => ctx.teardown());

  const { itIso } = ctx;

  itIso('Hospital A reads its own invoice', async () => {
    const invoice = await ctx.services!.billing.findOne(
      staffUser(ctx.world!.adminA),
      ctx.world!.invoiceAId,
    );
    expect(invoice.id).toBe(ctx.world!.invoiceAId);
  });

  itIso('Hospital A cannot read Hospital B invoice', async () => {
    await expect(
      ctx.services!.billing.findOne(
        staffUser(ctx.world!.adminA),
        ctx.world!.invoiceBId,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  itIso('Hospital A cannot initiate checkout for Hospital B invoice', async () => {
    await expect(
      ctx.services!.payments.initiatePayment(
        staffUser(ctx.world!.adminA),
        ctx.world!.invoiceBId,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    const paymentCount = await ctx.prisma!.payment.count({
      where: { invoiceId: ctx.world!.invoiceBId },
    });
    expect(paymentCount).toBe(1);
  });

  itIso('Hospital A cannot access Hospital B payment', async () => {
    await expect(
      ctx.services!.payments.getPayment(
        staffUser(ctx.world!.adminA),
        ctx.world!.paymentBId,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  itIso('Hospital A cannot initiate refund for Hospital B payment', async () => {
    const refundCountBefore = await ctx.prisma!.refund.count({
      where: { paymentId: ctx.world!.paymentBId },
    });
    await expect(
      ctx.services!.refunds.createRefund(
        staffUser(ctx.world!.adminA),
        ctx.world!.paymentBId,
        { amount: '10.00', reason: 'tenant test' },
        `tenant-refund-${ctx.world!.runId}`,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    const refundCountAfter = await ctx.prisma!.refund.count({
      where: { paymentId: ctx.world!.paymentBId },
    });
    expect(refundCountAfter).toBe(refundCountBefore);
  });

  itIso('rejects invoice create when patient belongs to another hospital', async () => {
    const world = ctx.world!;
    await expect(
      ctx.services!.billing.create(staffUser(world.adminA), {
        patientId: world.patientBId,
        branchId: world.branchA1Id,
        items: [
          {
            description: 'Cross-tenant item',
            quantity: 1,
            unitPrice: '100.00',
          },
        ],
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});