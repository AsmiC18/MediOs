import { NotFoundException, UnauthorizedException } from '@nestjs/common';
import { toStaffJwtUser } from '../../auth/staff-jwt-payload.util';
import { PATIENT_PRINCIPAL_TYPE } from '../../portal/portal.types';
import {
  createTenantIsolationContext,
  patientPrincipal,
} from './tenant-isolation.harness';

describe('Tenant isolation — patient portal (PostgreSQL)', () => {
  const ctx = createTenantIsolationContext();

  beforeAll(() => ctx.connect());
  afterAll(() => ctx.teardown());

  const { itIso } = ctx;

  itIso('Patient A can access own invoice', async () => {
    const invoice = await ctx.services!.portalBilling.getInvoice(
      patientPrincipal(ctx.world!, 'A'),
      ctx.world!.invoiceAId,
    );
    expect(invoice.id).toBe(ctx.world!.invoiceAId);
  });

  itIso('Patient A cannot access Patient B invoice', async () => {
    await expect(
      ctx.services!.portalBilling.getInvoice(
        patientPrincipal(ctx.world!, 'A'),
        ctx.world!.invoiceBId,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  itIso('Patient A cannot access Patient B appointment via portal', async () => {
    const appointments = ctx.services!.appointments;
    await expect(
      appointments.findOneForPortalPatient(
        patientPrincipal(ctx.world!, 'A'),
        ctx.world!.appointmentBId,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  itIso('Patient A cannot access Patient B prescriptions', async () => {
    const world = ctx.world!;
    const records = await ctx.services!.portalRecords.getPrescriptions(
      patientPrincipal(world, 'A'),
    );
    expect(records.items.every((row) => row.id !== world.prescriptionBId)).toBe(true);
    expect(records.items.some((row) => row.id === world.prescriptionAId)).toBe(true);
  });

  itIso('Staff JWT cannot authenticate as portal patient', () => {
    expect(() =>
      toStaffJwtUser({
        principalType: PATIENT_PRINCIPAL_TYPE,
        sub: ctx.world!.patientAId,
        hospitalId: ctx.world!.hospitalAId,
        roleId: 'fake',
      }),
    ).toThrow(UnauthorizedException);
  });

  itIso('Patient A can access own payment via portal billing boundary', async () => {
    const world = ctx.world!;
    const payment = await ctx.services!.portalBilling.getPayment(
      patientPrincipal(world, 'A'),
      world.paymentAId,
    );
    expect(payment.id).toBe(world.paymentAId);
  });

  itIso('Patient A cannot access Patient B payment via portal billing', async () => {
    const world = ctx.world!;
    await expect(
      ctx.services!.portalBilling.getPayment(
        patientPrincipal(world, 'A'),
        world.paymentBId,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  itIso('Portal guard rejects staff-shaped principal', async () => {
    const guard = ctx.services!.portalPrincipalGuard;
    const context = {
      switchToHttp: () => ({
        getRequest: () => ({
          user: {
            principalType: 'STAFF',
            patientId: ctx.world!.patientAId,
            hospitalId: ctx.world!.hospitalAId,
          },
        }),
      }),
    } as never;
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});