export const HOSPITAL_EMAIL_NOT_CONFIGURED = 'hospital_email_not_configured';
export const HOSPITAL_RESEND_API_KEY_INVALID = 'hospital_resend_api_key_invalid';

const EMAIL_PATTERN =
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function assertValidFromEmail(fromEmail: string): void {
  const trimmed = fromEmail.trim();
  if (!EMAIL_PATTERN.test(trimmed)) {
    throw new Error('fromEmail must be a valid email address');
  }
}

export function formatResendFromAddress(
  fromName: string,
  fromEmail: string,
): string {
  const name = fromName.trim().replace(/"/g, "'");
  const email = fromEmail.trim();
  return `${name} <${email}>`;
}