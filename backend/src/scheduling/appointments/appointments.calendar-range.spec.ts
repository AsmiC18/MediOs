import { BadRequestException } from '@nestjs/common';
import { AppointmentsService } from './appointments.service';

describe('Appointment calendar windows', () => {
  const actor = { sub: 'staff', hospitalId: 'hospital', branchId: 'branch' };
  function setup() {
    const findMany = jest.fn().mockResolvedValue([]);
    const service = new AppointmentsService({ appointment: { findMany } } as never,
      { log: jest.fn() } as never, {} as never, {} as never, {} as never);
    return { service, findMany };
  }
  it('includes appointments overlapping either boundary while retaining tenant/branch filters', async () => {
    const { service, findMany } = setup();
    await service.findAll(actor, { startAt: '2026-12-15T00:00:00Z', endAt: '2026-12-16T00:00:00Z' });
    expect(findMany.mock.calls[0][0].where).toEqual({ hospitalId: 'hospital', branchId: 'branch',
      endAt: { gt: new Date('2026-12-15T00:00:00Z') }, startAt: { lt: new Date('2026-12-16T00:00:00Z') } });
  });
  it.each([
    { startAt: 'invalid' }, { endAt: 'invalid' },
    { startAt: '2026-12-16T00:00:00Z', endAt: '2026-12-15T00:00:00Z' },
  ])('rejects invalid date bounds before querying Prisma', async filters => {
    const { service, findMany } = setup();
    await expect(service.findAll(actor, filters)).rejects.toThrow(BadRequestException);
    expect(findMany).not.toHaveBeenCalled();
  });
});
