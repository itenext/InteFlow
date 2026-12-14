import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type {
  AccountUsage,
  ApiSuccess,
  DirectoryUser,
  PublicUser,
  UserWithTemporaryPassword,
} from '@inteflow/shared';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { ListUsersQuery } from './dto/list-users.query.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { UsersService } from './users.service.js';

@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Roles('ADMIN')
  @Get()
  @ApiOperation({ summary: 'List accounts (Admin)' })
  list(@Query() query: ListUsersQuery): Promise<ApiSuccess<PublicUser[]>> {
    return this.users.list(query);
  }

  @Get('directory')
  @ApiOperation({ summary: 'Active teammates: id, name and role only' })
  directory(): Promise<DirectoryUser[]> {
    return this.users.directory();
  }

  @Roles('ADMIN')
  @Get('usage')
  @ApiOperation({ summary: 'Active accounts used and the limit (Admin)' })
  usage(): Promise<AccountUsage> {
    return this.users.usage();
  }

  @Patch('me')
  @ApiOperation({ summary: 'Update your own name and timezone' })
  updateProfile(
    @CurrentUser() actor: AuthUser,
    @Body() dto: UpdateProfileDto,
  ): Promise<PublicUser> {
    return this.users.updateProfile(actor, dto);
  }

  @Roles('ADMIN')
  @Post()
  @ApiOperation({
    summary: 'Create a Team Member (Admin)',
    description:
      'Returns a temporary password once. The member must change it at first sign-in. Fails when the active-account limit is reached.',
  })
  create(
    @CurrentUser() actor: AuthUser,
    @Body() dto: CreateUserDto,
  ): Promise<UserWithTemporaryPassword> {
    return this.users.create(actor, dto);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get an account (Admin: anyone; Team Member: only yourself)',
  })
  findOne(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PublicUser> {
    return this.users.findOne(actor, id);
  }

  @Roles('ADMIN')
  @Patch(':id')
  @ApiOperation({ summary: 'Edit an account (Admin)' })
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserDto,
  ): Promise<PublicUser> {
    return this.users.update(actor, id, dto);
  }

  @Roles('ADMIN')
  @Post(':id/deactivate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Deactivate a Team Member (Admin)' })
  deactivate(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PublicUser> {
    return this.users.deactivate(actor, id);
  }

  @Roles('ADMIN')
  @Post(':id/reactivate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reactivate a Team Member (Admin)' })
  reactivate(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PublicUser> {
    return this.users.reactivate(actor, id);
  }

  @Roles('ADMIN')
  @Post(':id/reset-credentials')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Issue a new temporary password (Admin)',
    description:
      'Returns the temporary password once and signs the member out everywhere.',
  })
  resetCredentials(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<UserWithTemporaryPassword> {
    return this.users.resetCredentials(actor, id);
  }
}
