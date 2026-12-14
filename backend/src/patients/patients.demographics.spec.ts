import { PatientsService } from './patients.service';
import { UpdatePatientDto } from './dto/update-patient.dto';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

describe('Clear optional patient demographics', () => {
  it('accepts explicit nulls but still rejects invalid non-null values', async () => {
    expect(await validate(plainToInstance(UpdatePatientDto, { email: null, dateOfBirth: null, gender: null }))).toHaveLength(0);
    expect(await validate(plainToInstance(UpdatePatientDto, { email: 'invalid', dateOfBirth: 'invalid', gender: 'invalid' }))).toHaveLength(3);
  });
  it('clears date of birth instead of converting null to 1 January 1970', async () => {
    const patient = { id: 'patient', hospitalId: 'hospital', branchId: null, mergedIntoPatientId: null,
      allergies: [], chronicConditions: [], emergencyContacts: null };
    const update = jest.fn().mockResolvedValue(patient);
    const prisma = { patient: { findUnique: jest.fn().mockResolvedValue(patient) },
      $transaction: jest.fn().mockImplementation(callback => callback({ patient: { update } })) };
    const service = new PatientsService(prisma as never, { log: jest.fn() } as never, {} as never, {} as never);
    await service.update({ sub: 'operator', hospitalId: 'hospital' }, 'patient', { dateOfBirth: null });
    expect(update.mock.calls[0][0].data.dateOfBirth).toBeNull();
    await service.update({ sub: 'operator', hospitalId: 'hospital' }, 'patient', {});
    expect(update.mock.calls[1][0].data).not.toHaveProperty('dateOfBirth');
  });
});
