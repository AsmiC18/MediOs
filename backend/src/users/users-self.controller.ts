import { Body, Controller, Get, Patch, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RbacAuthenticatedUser } from '../roles/role.constants';
import { UsersService } from './users.service';
import { ApiStaffController } from '../common/swagger/swagger-api.decorators';
import {
  ApiOkResponse,
  ApiOperation,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ChangeOwnPasswordDto } from './dto/change-own-password.dto';

/**
 * Self-service staff routes: JWT session validation only (no RBAC permission gate).
 */
@ApiStaffController('Users')
@Controller('users')
@UseGuards(JwtAuthGuard)
export class UsersSelfController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  @ApiOperation({
    summary: 'Current staff profile',
    description:
      'Returns the authenticated user profile and role permission names. Does not require users:read.',
  })
  @ApiOkResponse({
    description:
      'Staff profile fields from STAFF_PROFILE_SELECT plus sorted permissions: string[].',
  })
  getMe(@Request() req: { user: RbacAuthenticatedUser }) {
    return this.usersService.getAuthenticatedProfile(req.user);
  }

  @Patch('me/password')
  @ApiOperation({
    summary: 'Change own password',
    description:
      'Verifies the current password, updates the hash, and revokes all active AuthSession rows for this user.',
  })
  @ApiOkResponse({
    schema: {
      properties: { success: { type: 'boolean', example: true } },
    },
  })
  @ApiUnauthorizedResponse({ description: 'Current password is incorrect.' })
  changePassword(
    @Request() req: { user: RbacAuthenticatedUser },
    @Body() dto: ChangeOwnPasswordDto,
  ) {
    return this.usersService.changeAuthenticatedPassword(req.user, dto);
  }
}