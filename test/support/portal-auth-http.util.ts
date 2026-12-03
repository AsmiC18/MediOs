import jwt from 'jsonwebtoken';
import { resolveJwtSecret } from '../../src/common/config/jwt.config';
import { PATIENT_PRINCIPAL_TYPE } from '../../src/portal/portal.types';

export type PortalHttpAuthPrincipal = {
  patientId: string;
  hospitalId: string;
  branchId?: string | null;
};

export function signPortalBearerToken(principal: PortalHttpAuthPrincipal): string {
  return jwt.sign(
    {
      principalType: PATIENT_PRINCIPAL_TYPE,
      sub: principal.patientId,
      hospitalId: principal.hospitalId,
      branchId: principal.branchId ?? null,
    },
    resolveJwtSecret(),
    { expiresIn: '15m' },
  );
}

export function portalAuthorizationHeader(principal: PortalHttpAuthPrincipal): {
  Authorization: string;
} {
  return { Authorization: `Bearer ${signPortalBearerToken(principal)}` };
}