const TRANSIENT_RESEND_REASON_PREFIXES = [
  'resend_rate_limit',
  'resend_internal_server_error',
  'resend_application_error',
  'resend_request_error',
] as const;

const PERMANENT_RESEND_REASON_PREFIXES = [
  'resend_validation_error',
  'resend_invalid_from_address',
  'resend_missing_required_field',
] as const;

export function isTransientResendFailureReason(reason: string): boolean {
  const normalized = reason.trim().toLowerCase();
  if (!normalized) {
    return false;
  }
  if (TRANSIENT_RESEND_REASON_PREFIXES.some((p) => normalized === p)) {
    return true;
  }
  if (PERMANENT_RESEND_REASON_PREFIXES.some((p) => normalized === p)) {
    return false;
  }
  if (normalized === 'resend_request_error') {
    return true;
  }
  return normalized.startsWith('resend_') && normalized.includes('timeout');
}

export function isPermanentResendUnavailable(reason: string): boolean {
  const normalized = reason.trim().toLowerCase();
  return (
    normalized === 'hospital_email_not_configured' ||
    normalized === 'resend_api_key_missing' ||
    normalized === 'hospital_resend_api_key_invalid'
  );
}