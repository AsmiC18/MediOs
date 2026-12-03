import { NOTIFICATION_CHANNEL_EMAIL } from './notification.constants';

/** Patient transactional email outbox snapshot (no recipient — resolved at dispatch). */
export type PatientEmailEventSnapshot = {
  channel: typeof NOTIFICATION_CHANNEL_EMAIL;
  text: string;
  emailSubject: string;
  emailBody: string;
};

export function buildPatientEmailEventSnapshot(input: {
  emailSubject: string;
  text: string;
}): PatientEmailEventSnapshot {
  const body = input.text;
  return {
    channel: NOTIFICATION_CHANNEL_EMAIL,
    text: body,
    emailSubject: input.emailSubject,
    emailBody: body,
  };
}

export const PATIENT_EMAIL_SUBJECT = {
  appointmentBooked: 'Appointment confirmation',
  appointmentCancelled: 'Appointment cancelled',
  appointmentRescheduled: 'Appointment rescheduled',
  appointmentReminder: 'Appointment reminder',
  prescriptionCreated: 'Your prescription is ready',
  npsRequest: 'We value your feedback',
  engagementFollowUp: 'Follow-up from your care team',
  winback: 'We would like to see you again',
} as const;