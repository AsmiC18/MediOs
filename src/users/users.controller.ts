import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RbacAuthenticatedUser } from '../roles/role.constants';
import { AssignUserBranchDto } from './dto/assign-user-branch.dto';
import { AssignUserRoleDto } from './dto/assign-user-role.dto';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UpdateUserStatusDto } from './dto/update-user-status.dto';
import { UserQueryDto } from './dto/user-query.dto';
import { UsersService } from './users.service';
import { ApiStaffController } from '../common/swagger/swagger-api.decorators';

@ApiStaffController('Users')
@Controller('users')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @RequirePermissions('users:read')
  findAll(
    @Request() req: { user: RbacAuthenticatedUser },
    @Query() query: UserQueryDto,
  ) {
    return this.usersService.findAll(req.user, query);
  }

  @Post()
  @RequirePermissions('users:manage')
  create(
    @Request() req: { user: RbacAuthenticatedUser },
    @Body() dto: CreateUserDto,
  ) {
    return this.usersService.create(req.user, dto);
  }

  @Get(':id')
  @RequirePermissions('users:read')
  findOne(
    @Request() req: { user: RbacAuthenticatedUser },
    @Param('id') id: string,
  ) {
    return this.usersService.findOne(req.user, id);
  }

  @Patch(':id/status')
  @RequirePermissions('users:manage')
  updateStatus(
    @Request() req: { user: RbacAuthenticatedUser },
    @Param('id') id: string,
    @Body() dto: UpdateUserStatusDto,
  ) {
    return this.usersService.updateStatus(req.user, id, dto);
  }

  @Patch(':id/role')
  @RequirePermissions('users:manage')
  assignRole(
    @Request() req: { user: RbacAuthenticatedUser },
    @Param('id') id: string,
    @Body() dto: AssignUserRoleDto,
  ) {
    return this.usersService.assignRole(req.user, id, dto);
  }

  @Patch(':id/branch')
  @RequirePermissions('users:manage')
  assignBranch(
    @Request() req: { user: RbacAuthenticatedUser },
    @Param('id') id: string,
    @Body() dto: AssignUserBranchDto,
  ) {
    return this.usersService.assignBranch(req.user, id, dto);
  }

  @Patch(':id')
  @RequirePermissions('users:manage')
  update(
    @Request() req: { user: RbacAuthenticatedUser },
    @Param('id') id: string,
    @Body() dto: UpdateUserDto,
  ) {
    return this.usersService.update(req.user, id, dto);
  }
}