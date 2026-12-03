const ROUTE_TOKEN_BYTES = 32;

export const HOSPITAL_RAZORPAY_WEBHOOK_SECRET_RETENTION_MS = 72 * 60 * 60 * 1000;

export const HOSPITAL_RAZORPAY_ROUTE_TOKEN_BYTES = ROUTE_TOKEN_BYTES;

export function buildHospitalRazorpayWebhookUrl(routeToken: string): string {
  const base = (process.env.MEDIOS_PUBLIC_API_URL ?? process.env.PUBLIC_API_URL ?? '')
    .trim()
    .replace(/\/$/, '');
  const path = `/webhooks/razorpay/${routeToken}`;
  return base ? `${base}${path}` : path;
}