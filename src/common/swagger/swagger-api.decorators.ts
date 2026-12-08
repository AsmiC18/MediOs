import { applyDecorators } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiForbiddenResponse,
} from '@nestjs/swagger';
import { STAFF_JWT_BEARER_SCHEME } from './swagger.constants';

/** Staff routes protected by JwtAuthGuard (+ optional PermissionsGuard). */
export function ApiStaffController(tag: string) {
  return applyDecorators(
    ApiTags(tag),
    ApiBearerAuth(STAFF_JWT_BEARER_SCHEME),
    ApiUnauthorizedResponse({ description: 'Missing, invalid, or revoked staff session.' }),
    ApiForbiddenResponse({ description: 'Insufficient permissions or feature not enabled.' }),
  );
}

/** Routes without staff JWT (login, health, signed webhooks, patient portal auth). */
export function ApiPublicTag(tag: string) {
  return applyDecorators(ApiTags(tag));
}