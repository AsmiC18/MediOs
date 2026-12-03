import { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { isProduction } from './app-environment';

/**
 * Helmet options for a JSON API behind optional reverse-proxy TLS termination.
 * CSP / COEP / CORP are disabled so credentialed CORS and existing integrations stay unchanged.
 */
export function buildHelmetMiddleware(): ReturnType<typeof helmet> {
  return helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: false,
    hsts: isProduction()
      ? {
          maxAge: 31_536_000,
          includeSubDomains: true,
        }
      : false,
  });
}

/** Apply baseline HTTP security headers to the Nest Express adapter. */
export function applyHttpSecurityHeaders(app: NestExpressApplication): void {
  app.use(buildHelmetMiddleware());
}
