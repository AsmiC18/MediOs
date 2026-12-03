import { DiagnosticResultFlag } from '@prisma/client';
import { mapPortalDiagnostics } from '../portal/portal-records/portal-record-response.mapper';
import { DEFAULT_ROLE_TEMPLATES } from '../roles/role-templates';
import { DIAGNOSTICS_VERIFY_PERMISSION } from './diagnostics.permissions';

describe('diagnostics verification policy', () => {
  it('grants diagnostics:verify to the supervisor and not to entry roles', () => {
    const permissionsFor = (name: string) =>
      DEFAULT_ROLE_TEMPLATES.find((role) => role.name === name)?.permissions ??
      [];

    expect(permissionsFor('DIAGNOSTICS_SUPERVISOR')).toContain(
      DIAGNOSTICS_VERIFY_PERMISSION,
    );
    expect(permissionsFor('LAB_TECH')).not.toContain(
      DIAGNOSTICS_VERIFY_PERMISSION,
    );
    expect(permissionsFor('CLINICAL_LEAD')).not.toContain(
      DIAGNOSTICS_VERIFY_PERMISSION,
    );
    expect(permissionsFor('DOCTOR')).not.toContain(DIAGNOSTICS_VERIFY_PERMISSION);
  });

  it('omits preliminary result fields from the portal mapper', () => {
    const mapped = mapPortalDiagnostics({
      patientId: 'patient-1',
      orders: [
        {
          id: 'order-1',
          orderNumber: 'LAB-000001',
          orderedAt: new Date('2026-12-02T00:00:00.000Z'),
          status: 'PROCESSING',
          priority: 'NORMAL',
          encounterId: 'enc-1',
          branchId: null,
          tests: [
            {
              id: 'item-1',
              testCode: 'CBC',
              testName: 'Complete Blood Count',
              status: 'RESULTED',
              resultValue: 'PRELIM-9.9',
              resultFlag: DiagnosticResultFlag.HIGH,
              verifiedAt: null,
            },
          ],
        },
      ],
    });

    const test = mapped.orders[0].tests[0];
    expect(test.resultValue).toBeNull();
    expect(test.resultFlag).toBeNull();
    expect(test.verifiedAt).toBeNull();
    expect(JSON.stringify(mapped)).not.toContain('PRELIM-9.9');
    expect(JSON.stringify(mapped)).not.toContain('HIGH');
  });

  it('returns a result value only when the item is verified', () => {
    const verifiedAt = new Date('2026-12-02T01:00:00.000Z');
    const mapped = mapPortalDiagnostics({
      patientId: 'patient-1',
      orders: [
        {
          id: 'order-1',
          orderNumber: 'LAB-000001',
          orderedAt: new Date('2026-12-02T00:00:00.000Z'),
          status: 'PROCESSING',
          priority: 'NORMAL',
          encounterId: 'enc-1',
          branchId: null,
          tests: [
            {
              id: 'item-verified',
              testCode: 'CBC',
              testName: 'Complete Blood Count',
              status: 'VERIFIED',
              resultValue: '12.5',
              resultFlag: DiagnosticResultFlag.NORMAL,
              verifiedAt,
            },
            {
              id: 'item-partial',
              testCode: 'ESR',
              testName: 'ESR',
              status: 'VERIFIED',
              resultValue: 'STALE-VALUE',
              resultFlag: DiagnosticResultFlag.HIGH,
              verifiedAt: null,
            },
          ],
        },
      ],
    });

    expect(mapped.orders[0].tests[0]).toEqual(
      expect.objectContaining({
        resultValue: '12.5',
        resultFlag: DiagnosticResultFlag.NORMAL,
        verifiedAt: verifiedAt.toISOString(),
      }),
    );
    expect(mapped.orders[0].tests[1].resultValue).toBeNull();
    expect(mapped.orders[0].tests[1].resultFlag).toBeNull();
    expect(JSON.stringify(mapped)).not.toContain('STALE-VALUE');
  });
});
