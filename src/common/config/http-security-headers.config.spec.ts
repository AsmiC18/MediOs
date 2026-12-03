import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { HealthController } from '../health/health.controller';
import { PrismaService } from '../prisma/prisma.service';
import { buildCorsOptions } from './cors.config';
import { applyHttpSecurityHeaders } from './http-security-headers.config';

@Module({
  controllers: [HealthController],
  providers: [
    {
      provide: PrismaService,
      useValue: { isHealthy: async () => true },
    },
  ],
})
class SecurityHeadersTestModule {}

describe('HTTP security headers', () => {
  const originalNodeEnv = process.env.NODE_ENV;

  afterEach(async () => {
    process.env.NODE_ENV = originalNodeEnv;
  });

  async function createApp(): Promise<NestExpressApplication> {
    const app = await NestFactory.create<NestExpressApplication>(
      SecurityHeadersTestModule,
      { rawBody: true },
    );
    applyHttpSecurityHeaders(app);
    app.enableCors(buildCorsOptions());
    await app.init();
    return app;
  }

  it('sets baseline Helmet headers on JSON API responses', async () => {
    process.env.NODE_ENV = 'development';
    const app = await createApp();

    try {
      const response = await request(app.getHttpServer()).get('/').expect(200);

      expect(response.headers['x-content-type-options']).toBe('nosniff');
      expect(response.headers['x-frame-options']).toBe('SAMEORIGIN');
      expect(response.headers['referrer-policy']).toBe('no-referrer');
      expect(response.headers['content-security-policy']).toBeUndefined();
      expect(response.headers['strict-transport-security']).toBeUndefined();
    } finally {
      await app.close();
    }
  });

  it('enables HSTS only in production', async () => {
    process.env.NODE_ENV = 'production';
    process.env.CORS_ORIGINS = 'https://app.example.com';
    const app = await createApp();

    try {
      const response = await request(app.getHttpServer()).get('/health').expect(200);

      expect(response.headers['strict-transport-security']).toMatch(/max-age=/);
    } finally {
      await app.close();
    }
  });
});
