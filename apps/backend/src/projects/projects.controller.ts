import {
  Body,
  Controller,
  Delete,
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
  ActivityEntry,
  ApiSuccess,
  MilestoneView,
  ProjectDetail,
  ProjectMemberView,
  ProjectSummary,
} from '@inteflow/shared';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { AddMembersDto } from './dto/add-members.dto.js';
import { CreateProjectDto } from './dto/create-project.dto.js';
import { ListProjectsQuery, PageQuery } from './dto/list-projects.query.js';
import { CreateMilestoneDto, UpdateMilestoneDto } from './dto/milestone.dto.js';
import { UpdateProjectDto } from './dto/update-project.dto.js';
import { MilestonesService } from './milestones.service.js';
import { ProjectActivityService } from './project-activity.service.js';
import { ProjectMembersService } from './project-members.service.js';
import { ProjectsService } from './projects.service.js';

/**
 * Everyone signed in can read the projects they may see (the Admin: all;
 * a Team Member: the ones they belong to). Only the Admin changes them.
 */
@ApiTags('Projects')
@ApiBearerAuth()
@Controller('projects')
export class ProjectsController {
  constructor(
    private readonly projects: ProjectsService,
    private readonly members: ProjectMembersService,
    private readonly milestones: MilestonesService,
    private readonly activity: ProjectActivityService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'List projects you can see',
    description: 'Archived projects are left out unless archived=only|include.',
  })
  list(
    @CurrentUser() actor: AuthUser,
    @Query() query: ListProjectsQuery,
  ): Promise<ApiSuccess<ProjectSummary[]>> {
    return this.projects.list(actor, query);
  }

  @Roles('ADMIN')
  @Post()
  @ApiOperation({
    summary: 'Create a project (Admin)',
    description: 'The owner is added as a member automatically.',
  })
  create(
    @CurrentUser() actor: AuthUser,
    @Body() dto: CreateProjectDto,
  ): Promise<ProjectDetail> {
    return this.projects.create(actor, dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a project you can see' })
  findOne(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ProjectDetail> {
    return this.projects.findOne(actor, id);
  }

  @Roles('ADMIN')
  @Patch(':id')
  @ApiOperation({
    summary: 'Edit a project (Admin)',
    description: 'The key cannot change. Archived projects are read-only.',
  })
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProjectDto,
  ): Promise<ProjectDetail> {
    return this.projects.update(actor, id, dto);
  }

  @Roles('ADMIN')
  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Archive a project (Admin)' })
  archive(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ProjectDetail> {
    return this.projects.archive(actor, id);
  }

  @Roles('ADMIN')
  @Post(':id/unarchive')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Restore an archived project (Admin)',
    description: 'The project gets back the status it had before.',
  })
  unarchive(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ProjectDetail> {
    return this.projects.unarchive(actor, id);
  }

  @Get(':id/members')
  @ApiOperation({ summary: 'Current members of a project you can see' })
  listMembers(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ProjectMemberView[]> {
    return this.members.list(actor, id);
  }

  @Roles('ADMIN')
  @Post(':id/members')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Add active users to a project (Admin)' })
  addMembers(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddMembersDto,
  ): Promise<ProjectMemberView[]> {
    return this.members.add(actor, id, dto.userIds);
  }

  @Roles('ADMIN')
  @Delete(':id/members/:userId')
  @ApiOperation({
    summary: 'Remove a member (Admin)',
    description: 'The owner cannot be removed. History is kept.',
  })
  removeMember(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
  ): Promise<ProjectMemberView[]> {
    return this.members.remove(actor, id, userId);
  }

  @Get(':id/milestones')
  @ApiOperation({ summary: 'Milestones of a project you can see' })
  listMilestones(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<MilestoneView[]> {
    return this.milestones.list(actor, id);
  }

  @Roles('ADMIN')
  @Post(':id/milestones')
  @ApiOperation({ summary: 'Add a milestone (Admin)' })
  createMilestone(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateMilestoneDto,
  ): Promise<MilestoneView> {
    return this.milestones.create(actor, id, dto);
  }

  @Roles('ADMIN')
  @Patch(':id/milestones/:milestoneId')
  @ApiOperation({ summary: 'Edit a milestone (Admin)' })
  updateMilestone(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('milestoneId', ParseUUIDPipe) milestoneId: string,
    @Body() dto: UpdateMilestoneDto,
  ): Promise<MilestoneView> {
    return this.milestones.update(actor, id, milestoneId, dto);
  }

  @Roles('ADMIN')
  @Delete(':id/milestones/:milestoneId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a milestone (Admin)' })
  removeMilestone(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('milestoneId', ParseUUIDPipe) milestoneId: string,
  ): Promise<void> {
    return this.milestones.remove(actor, id, milestoneId);
  }

  @Get(':id/activity')
  @ApiOperation({ summary: 'What happened in a project, newest first' })
  listActivity(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: PageQuery,
  ): Promise<ApiSuccess<ActivityEntry[]>> {
    return this.activity.list(actor, id, query.page, query.pageSize);
  }
}
