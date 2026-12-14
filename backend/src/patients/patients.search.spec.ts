import { PatientsService } from './patients.service';

describe('Patient free-text search scope', () => {
  function setup() {
    const prisma = {
      patient: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
      $transaction: jest.fn().mockImplementation(promises => Promise.all(promises)),
    };
    const audit = { log: jest.fn().mockResolvedValue(undefined) };
    return { prisma, service: new PatientsService(prisma as never, audit as never, {} as never, {} as never) };
  }
  it('keeps hospital, branch, risk and merged-record filters outside search alternatives', async () => {
    const { prisma, service } = setup();
    await service.findAll({ sub: 'operator', hospitalId: 'hospital', branchId: 'branch-a' }, {
      search: 'Jane Smith', branchId: 'other-branch', isAtRisk: true, page: 2, limit: 20,
    });
    const query = prisma.patient.findMany.mock.calls[0][0];
    expect(query.where).toMatchObject({ hospitalId: 'hospital', branchId: 'branch-a', mergedIntoPatientId: null, isAtRisk: true });
    expect(query.skip).toBe(20);
    expect(query.where.OR[0].AND).toHaveLength(2);
    expect(query.where.OR[0].AND[1].OR).toContainEqual({ lastName: { contains: 'Smith', mode: 'insensitive' } });
  });
  it('searches formatted phone numbers without adding an empty phone alternative for names', async () => {
    const { prisma, service } = setup();
    const actor = { sub: 'operator', hospitalId: 'hospital' };
    await service.findAll(actor, { search: '+91 98765-43210' });
    expect(prisma.patient.findMany.mock.calls[0][0].where.OR).toContainEqual({ phone: { contains: '919876543210' } });
    await service.findAll(actor, { search: 'Jane' });
    expect(prisma.patient.findMany.mock.calls[1][0].where.OR.some(item => 'phone' in item)).toBe(false);
  });
});
