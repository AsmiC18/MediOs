import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from '../src/app.module';
import { STAFF_JWT_BEARER_SCHEME } from '../src/common/swagger/swagger.constants';

describe('OpenAPI document', () => {
  let app: INestApplication;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('generates staff JWT security scheme and key self-service paths', () => {
    const config = new DocumentBuilder()
      .setTitle('MediOS API')
      .addBearerAuth(
        { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
        STAFF_JWT_BEARER_SCHEME,
      )
      .build();

    const document = SwaggerModule.createDocument(app, config);
    const paths = document.paths ?? {};

    expect(document.components?.securitySchemes?.[STAFF_JWT_BEARER_SCHEME]).toBeDefined();
    expect(paths['/users/me']?.get).toBeDefined();
    expect(paths['/users/me/password']?.patch).toBeDefined();
    expect(paths['/auth/login']?.post).toBeDefined();

    const meGet = paths['/users/me']?.get;
    expect(meGet?.security).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ [STAFF_JWT_BEARER_SCHEME]: [] }),
      ]),
    );

    const loginPost = paths['/auth/login']?.post;
    expect(loginPost?.security ?? []).toEqual([]);

    expect(paths['/auth/test']).toBeUndefined();
  });

  it('documents prioritized operation tags across modules', () => {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().setTitle('MediOS API').build(),
    );

    const allTags = new Set<string>();
    for (const pathItem of Object.values(document.paths ?? {})) {
      for (const operation of Object.values(pathItem ?? {})) {
        for (const tag of operation?.tags ?? []) {
          allTags.add(tag);
        }
      }
    }

    for (const expected of [
      'Authentication',
      'Users',
      'Patients',
      'Billing',
      'ABDM',
    ]) {
      expect(allTags.has(expected)).toBe(true);
    }
  });
});