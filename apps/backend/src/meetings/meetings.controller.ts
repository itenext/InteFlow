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
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type {
  MeetingDetail,
  MeetingSummary,
  MentionCandidate,
} from '@inteflow/shared';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import {
  CreateActionItemDto,
  CreateMeetingDto,
  CreateTaskFromActionDto,
  ListMeetingsQuery,
  MeetingPeopleQuery,
  MinutesDto,
  RespondDto,
  UpdateMeetingDto,
} from './dto/meeting.dto.js';
import { MeetingsService } from './meetings.service.js';

const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('Meetings')
@ApiBearerAuth()
@Controller('meetings')
export class MeetingsController {
  constructor(private readonly meetings: MeetingsService) {}

  @Get()
  @ApiOperation({
    summary: 'Your meetings (Admin: all). Upcoming, past, or a time range',
  })
  list(
    @CurrentUser() actor: AuthUser,
    @Query() query: ListMeetingsQuery,
  ): Promise<MeetingSummary[]> {
    return this.meetings.list(actor, query);
  }

  @Get('people')
  @ApiOperation({ summary: 'Who can be invited (to a project meeting)' })
  people(
    @CurrentUser() actor: AuthUser,
    @Query() query: MeetingPeopleQuery,
  ): Promise<MentionCandidate[]> {
    return this.meetings.people(actor, query.projectId);
  }

  @Post()
  @ApiOperation({ summary: 'Schedule a meeting (you are the organizer)' })
  create(
    @CurrentUser() actor: AuthUser,
    @Body() dto: CreateMeetingDto,
  ): Promise<MeetingDetail> {
    return this.meetings.create(actor, dto);
  }

  @Get(':id')
  get(
    @CurrentUser() actor: AuthUser,
    @Id() id: string,
  ): Promise<MeetingDetail> {
    return this.meetings.findOne(actor, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Organizer or Admin: change details or invites' })
  update(
    @CurrentUser() actor: AuthUser,
    @Id() id: string,
    @Body() dto: UpdateMeetingDto,
  ): Promise<MeetingDetail> {
    return this.meetings.update(actor, id, dto);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Organizer or Admin: cancel (kept, marked)' })
  cancel(
    @CurrentUser() actor: AuthUser,
    @Id() id: string,
  ): Promise<MeetingDetail> {
    return this.meetings.cancel(actor, id);
  }

  @Post(':id/respond')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Invited people: going or not going' })
  respond(
    @CurrentUser() actor: AuthUser,
    @Id() id: string,
    @Body() dto: RespondDto,
  ): Promise<MeetingDetail> {
    return this.meetings.respond(actor, id, dto.response);
  }

  @Put(':id/minutes')
  @ApiOperation({ summary: 'Organizer, attendees or Admin: save the minutes' })
  minutes(
    @CurrentUser() actor: AuthUser,
    @Id() id: string,
    @Body() dto: MinutesDto,
  ): Promise<MeetingDetail> {
    return this.meetings.saveMinutes(actor, id, dto.minutes);
  }

  @Post(':id/action-items')
  @ApiOperation({ summary: 'Add an action item to the minutes' })
  addActionItem(
    @CurrentUser() actor: AuthUser,
    @Id() id: string,
    @Body() dto: CreateActionItemDto,
  ): Promise<MeetingDetail> {
    return this.meetings.addActionItem(actor, id, dto);
  }

  @Delete(':id/action-items/:itemId')
  deleteActionItem(
    @CurrentUser() actor: AuthUser,
    @Id() id: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
  ): Promise<MeetingDetail> {
    return this.meetings.deleteActionItem(actor, id, itemId);
  }

  @Post(':id/action-items/:itemId/task')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Admin: turn an action item into a task' })
  createTask(
    @CurrentUser() actor: AuthUser,
    @Id() id: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() dto: CreateTaskFromActionDto,
  ): Promise<MeetingDetail> {
    return this.meetings.createTask(actor, id, itemId, dto.projectId);
  }
}
