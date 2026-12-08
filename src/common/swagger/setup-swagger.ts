import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import {
  STAFF_JWT_BEARER_SCHEME,
  SWAGGER_JSON_PATH,
  SWAGGER_UI_PATH,
} from './swagger.constants';

const API_TAGS = [
  'Authentication',
  'Health',
  'Users',
  'Roles & Permissions',
  'Hospitals & Branches',
  'Plans',
  'Patients',
  'Patient Privacy',
  'Patient Engagement',
  'Scheduling',
  'OPD',
  'IPD',
  'Emergency',
  'Clinical',
  'Pharmacy',
  'Diagnostics',
  'Billing',
  'Payments & Refunds',
  'Notifications',
  'Reports',
  'Audit',
  'Attendance & Workforce',
  'Surgery',
  'Insurance',
  'ABDM',
  'Patient Portal',
  'Webhooks',
] as const;

export function setupSwagger(app: INestApplication): void {
  const config = new DocumentBuilder()
    .setTitle('MediOS API')
    .setDescription(
      [
        'MediOS hospital operations REST API.',
        '',
        '**Staff authentication:** Obtain an access token from `POST /auth/login`.',
        'Staff JWTs are session-bound (`sid` claim must match an active `AuthSession` row).',
        'Send `Authorization: Bearer <access_token>` on protected staff routes.',
        '',
        '**RBAC:** Most staff routes require permission grants on the user role in addition to a valid session.',
        '`GET /users/me` and `PATCH /users/me/password` require only a valid staff session.',
        '',
        '**Patient portal:** Use `POST /portal/auth/login` and portal JWTs for `/portal/*` routes.',
        '',
        '**ABDM:** Sandbox/live gateway features depend on `ABDM_ENABLED` and credentials;',
        'several live adapters return 503 until NHA endpoints are verified.',
        '',
        '**External integrations:** Razorpay, Resend, and diagnostic lab aggregators may run in mock/manual modes;',
        'production credentials are operator-configured and not implied by this document.',
      ].join('\n'),
    )
    .setVersion('1.0.0')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description:
          'Staff access JWT from POST /auth/login. Requires a valid server-side session (sid).',
      },
      STAFF_JWT_BEARER_SCHEME,
    );

  for (const tag of API_TAGS) {
    config.addTag(tag);
  }

  const document = SwaggerModule.createDocument(app, config.build(), {
    operationIdFactory: (controllerKey, methodKey) =>
      `${controllerKey}_${methodKey}`,
  });

  SwaggerModule.setup(SWAGGER_UI_PATH, app, document, {
    jsonDocumentUrl: SWAGGER_JSON_PATH,
    swaggerOptions: {
      persistAuthorization: true,
      tagsSorter: 'alpha',
      operationsSorter: 'alpha',
    },
  });
}