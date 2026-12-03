/**
 * Thrown when an email provider error should be retried by the job worker
 * (notification stays PENDING; job is marked failed with backoff).
 */
export class EmailDispatchRetryableError extends Error {
  readonly reason: string;

  constructor(reason: string) {
    super(`email_dispatch_retryable:${reason}`);
    this.name = 'EmailDispatchRetryableError';
    this.reason = reason;
  }
}