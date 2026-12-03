import { Injectable } from '@nestjs/common';
import { Notification, Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';

function extractPayloadData(
  payload: unknown,
): Record<string, unknown> | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return null;
  }
  const root = payload as Record<string, unknown>;
  const data = root.data;
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    return data as Record<string, unknown>;
  }
  return root;
}

function resolvePatientId(
  notification: Notification,
): string | null {
  if (notification.patientId) {
    return notification.patientId;
  }
  const data = extractPayloadData(notification.payload);
  const patientId = data?.patientId;
  return typeof patientId === 'string' && patientId.length > 0
    ? patientId
    : null;
}

@Injectable()
export class PatientEmailRecipientService {
  constructor(private readonly prisma: PrismaService) {}

  async resolvePatientEmail(
    notification: Notification,
    client?: Prisma.TransactionClient,
  ): Promise<string | null> {
    const patientId = resolvePatientId(notification);
    if (!patientId) {
      return null;
    }

    const db = client ?? this.prisma;
    const patient = await db.patient.findFirst({
      where: {
        id: patientId,
        hospitalId: notification.hospitalId,
      },
      select: { email: true },
    });

    const email = patient?.email?.trim();
    return email && email.length > 0 ? email : null;
  }
}