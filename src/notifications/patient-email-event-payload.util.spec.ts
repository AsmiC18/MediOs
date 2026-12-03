import { NOTIFICATION_CHANNEL_EMAIL } from './notification.constants';
import {
  PATIENT_EMAIL_SUBJECT,
  buildPatientEmailEventSnapshot,
} from './patient-email-event-payload.util';

describe('patient email event payload util', () => {
  it('builds email channel snapshot without recipient', () => {
    const snapshot = buildPatientEmailEventSnapshot({
      emailSubject: PATIENT_EMAIL_SUBJECT.appointmentBooked,
      text: 'Body copy',
    });

    expect(snapshot.channel).toBe(NOTIFICATION_CHANNEL_EMAIL);
    expect(snapshot.emailSubject).toBe(PATIENT_EMAIL_SUBJECT.appointmentBooked);
    expect(snapshot.emailBody).toBe('Body copy');
    expect(snapshot).not.toHaveProperty('emailTo');
  });
});