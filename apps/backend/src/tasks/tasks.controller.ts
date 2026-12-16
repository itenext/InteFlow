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
  ApiSuccess,
  CalendarItem,
  LabelView,
  TaskAssignmentHistoryView,
  MentionCandidate,
  TaskCommentView,
  TaskDetail,
  TaskReviewView,
  TaskSummary,
  TaskUpdateView,
} from '@inteflow/shared';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { CalendarService } from './calendar.service.js';
import {
  CreateTaskDto,
  SetAssigneesDto,
  UpdateTaskDto,
} from './dto/create-task.dto.js';
import { CalendarQuery, ListTasksQuery } from './dto/list-tasks.query.js';
import {
  CommentDto,
  CreateTaskUpdateDto,
  OptionalReasonDto,
  ReasonDto,
  ReviewTaskDto,
  SubmitTaskDto,
} from './dto/workflow.dto.js';
import {
  AddDependencyDto,
  ChecklistItemDto,
  LabelDto,
  SetLabelsDto,
  UpdateChecklistItemDto,
} from './dto/task-extras.dto.js';
import { TaskDiscussionService } from './task-discussion.service.js';
import { TaskExtrasService } from './task-extras.service.js';
import { TaskWorkflowService } from './task-workflow.service.js';
import { TasksService } from './tasks.service.js';

const Id = () => Param('id', ParseUUIDPipe);

/**
 * Tasks are visible to the Admin and to members of the task's project.
 * Status never changes through PATCH: only through the workflow routes,
 * and only an Admin review completes a task.
 */
@ApiTags('Tasks')
@ApiBearerAuth()
@Controller('tasks')
export class TasksController {
  constructor(
    private readonly tasks: TasksService,
    private readonly workflow: TaskWorkflowService,
    private readonly discussion: TaskDiscussionService,
    private readonly extras: TaskExtrasService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List tasks you can see' })
  list(
    @CurrentUser() actor: AuthUser,
    @Query() query: ListTasksQuery,
  ): Promise<ApiSuccess<TaskSummary[]>> {
    return this.tasks.list(actor, query);
  }

  @Roles('ADMIN')
  @Post()
  @ApiOperation({ summary: 'Create a task (Admin)' })
  create(
    @CurrentUser() actor: AuthUser,
    @Body() dto: CreateTaskDto,
  ): Promise<TaskDetail> {
    return this.tasks.create(actor, dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'A task, with the actions you may take' })
  findOne(
    @CurrentUser() actor: AuthUser,
    @Id() id: string,
  ): Promise<TaskDetail> {
    return this.tasks.findOne(actor, id);
  }

  @Roles('ADMIN')
  @Patch(':id')
  @ApiOperation({
    summary: 'Edit task details (Admin)',
    description: 'Does not change the status; use the workflow routes.',
  })
  update(
    @CurrentUser() actor: AuthUser,
    @Id() id: string,
    @Body() dto: UpdateTaskDto,
  ): Promise<TaskDetail> {
    return this.tasks.update(actor, id, dto);
  }

  @Roles('ADMIN')
  @Put(':id/assignees')
  @ApiOperation({ summary: 'Set the assignees (Admin)' })
  setAssignees(
    @CurrentUser() actor: AuthUser,
    @Id() id: string,
    @Body() dto: SetAssigneesDto,
  ): Promise<TaskDetail> {
    return this.tasks.setAssignees(actor, id, dto.userIds);
  }

  // ----- Checklist, links, labels, watching -----

  @Post(':id/checklist')
  @ApiOperation({ summary: 'Add a checklist item (assignees, Admin)' })
  addChecklistItem(
    @CurrentUser() actor: AuthUser,
    @Id() id: string,
    @Body() dto: ChecklistItemDto,
  ): Promise<TaskDetail> {
    return this.extras.addChecklistItem(actor, id, dto.text);
  }

  @Patch(':id/checklist/:itemId')
  @ApiOperation({
    summary: 'Tick, untick or rename an item (assignees, Admin)',
  })
  updateChecklistItem(
    @CurrentUser() actor: AuthUser,
    @Id() id: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() dto: UpdateChecklistItemDto,
  ): Promise<TaskDetail> {
    return this.extras.updateChecklistItem(actor, id, itemId, dto);
  }

  @Delete(':id/checklist/:itemId')
  @ApiOperation({ summary: 'Remove a checklist item (assignees, Admin)' })
  removeChecklistItem(
    @CurrentUser() actor: AuthUser,
    @Id() id: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
  ): Promise<TaskDetail> {
    return this.extras.removeChecklistItem(actor, id, itemId);
  }

  @Roles('ADMIN')
  @Post(':id/blocked-by')
  @ApiOperation({ summary: 'Mark the task as waiting on another (Admin)' })
  addDependency(
    @CurrentUser() actor: AuthUser,
    @Id() id: string,
    @Body() dto: AddDependencyDto,
  ): Promise<TaskDetail> {
    return this.extras.addDependency(actor, id, dto.taskId);
  }

  @Roles('ADMIN')
  @Delete(':id/blocked-by/:blockerId')
  @ApiOperation({ summary: 'Remove a "blocked by" link (Admin)' })
  removeDependency(
    @CurrentUser() actor: AuthUser,
    @Id() id: string,
    @Param('blockerId', ParseUUIDPipe) blockerId: string,
  ): Promise<TaskDetail> {
    return this.extras.removeDependency(actor, id, blockerId);
  }

  @Roles('ADMIN')
  @Put(':id/labels')
  @ApiOperation({ summary: 'Set the labels (Admin)' })
  setLabels(
    @CurrentUser() actor: AuthUser,
    @Id() id: string,
    @Body() dto: SetLabelsDto,
  ): Promise<TaskDetail> {
    return this.extras.setLabels(actor, id, dto.labelIds);
  }

  @Put(':id/watch')
  @ApiOperation({ summary: 'Watch the task (get its comments and reviews)' })
  watch(@CurrentUser() actor: AuthUser, @Id() id: string): Promise<TaskDetail> {
    return this.extras.watch(actor, id, true);
  }

  @Delete(':id/watch')
  @ApiOperation({ summary: 'Stop watching the task' })
  unwatch(
    @CurrentUser() actor: AuthUser,
    @Id() id: string,
  ): Promise<TaskDetail> {
    return this.extras.watch(actor, id, false);
  }

  // ----- Workflow -----

  @Post(':id/start')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Start work: To Do → In Progress (assignee)' })
  start(@CurrentUser() actor: AuthUser, @Id() id: string): Promise<TaskDetail> {
    return this.workflow.start(actor, id);
  }

  @Post(':id/submit-review')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Submit for review → In Review (assignee)',
    description: 'From In Progress or Revision Required. Needs a summary.',
  })
  submit(
    @CurrentUser() actor: AuthUser,
    @Id() id: string,
    @Body() dto: SubmitTaskDto,
  ): Promise<TaskDetail> {
    return this.workflow.submit(actor, id, dto.summary);
  }

  @Roles('ADMIN')
  @Post(':id/review')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Approve or request changes (Admin)',
    description:
      'APPROVE completes the task. REQUEST_CHANGES needs feedback and moves it to Revision Required.',
  })
  review(
    @CurrentUser() actor: AuthUser,
    @Id() id: string,
    @Body() dto: ReviewTaskDto,
  ): Promise<TaskDetail> {
    return this.workflow.review(actor, id, dto.decision, dto.feedback);
  }

  @Roles('ADMIN')
  @Post(':id/reopen')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reopen a completed task (Admin, reason required)' })
  reopen(
    @CurrentUser() actor: AuthUser,
    @Id() id: string,
    @Body() dto: ReasonDto,
  ): Promise<TaskDetail> {
    return this.workflow.reopen(actor, id, dto.reason);
  }

  @Roles('ADMIN')
  @Post(':id/hold')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Put a task on hold (Admin)' })
  hold(
    @CurrentUser() actor: AuthUser,
    @Id() id: string,
    @Body() dto: OptionalReasonDto,
  ): Promise<TaskDetail> {
    return this.workflow.hold(actor, id, dto.reason);
  }

  @Roles('ADMIN')
  @Post(':id/resume')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Take a task off hold (Admin)' })
  resume(
    @CurrentUser() actor: AuthUser,
    @Id() id: string,
  ): Promise<TaskDetail> {
    return this.workflow.resume(actor, id);
  }

  @Get(':id/reviews')
  @ApiOperation({ summary: 'Review history (oldest first)' })
  reviews(
    @CurrentUser() actor: AuthUser,
    @Id() id: string,
  ): Promise<TaskReviewView[]> {
    return this.tasks.reviews(actor, id);
  }

  @Get(':id/assignment-history')
  @ApiOperation({ summary: 'Who was assigned and unassigned, and when' })
  assignmentHistory(
    @CurrentUser() actor: AuthUser,
    @Id() id: string,
  ): Promise<TaskAssignmentHistoryView[]> {
    return this.tasks.assignmentHistory(actor, id);
  }

  // ----- Progress updates and comments -----

  @Get(':id/updates')
  @ApiOperation({ summary: 'Progress updates (newest first)' })
  updates(
    @CurrentUser() actor: AuthUser,
    @Id() id: string,
  ): Promise<TaskUpdateView[]> {
    return this.discussion.listUpdates(actor, id);
  }

  @Post(':id/updates')
  @ApiOperation({ summary: 'Post a progress update (assignee)' })
  postUpdate(
    @CurrentUser() actor: AuthUser,
    @Id() id: string,
    @Body() dto: CreateTaskUpdateDto,
  ): Promise<TaskUpdateView[]> {
    return this.discussion.postUpdate(actor, id, dto);
  }

  @Get(':id/people')
  @ApiOperation({ summary: 'Who can be @mentioned on this task' })
  people(
    @CurrentUser() actor: AuthUser,
    @Id() id: string,
  ): Promise<MentionCandidate[]> {
    return this.discussion.people(actor, id);
  }

  @Get(':id/comments')
  @ApiOperation({ summary: 'Comments (oldest first)' })
  comments(
    @CurrentUser() actor: AuthUser,
    @Id() id: string,
  ): Promise<TaskCommentView[]> {
    return this.discussion.listComments(actor, id);
  }

  @Post(':id/comments')
  @ApiOperation({ summary: 'Add a comment' })
  addComment(
    @CurrentUser() actor: AuthUser,
    @Id() id: string,
    @Body() dto: CommentDto,
  ): Promise<TaskCommentView[]> {
    return this.discussion.addComment(actor, id, dto);
  }

  @Patch(':id/comments/:commentId')
  @ApiOperation({ summary: 'Edit your own comment' })
  editComment(
    @CurrentUser() actor: AuthUser,
    @Id() id: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
    @Body() dto: CommentDto,
  ): Promise<TaskCommentView[]> {
    return this.discussion.editComment(actor, id, commentId, dto);
  }

  @Delete(':id/comments/:commentId')
  @ApiOperation({ summary: 'Delete a comment (yours, or any as Admin)' })
  deleteComment(
    @CurrentUser() actor: AuthUser,
    @Id() id: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
  ): Promise<TaskCommentView[]> {
    return this.discussion.deleteComment(actor, id, commentId);
  }
}

@ApiTags('Calendar')
@ApiBearerAuth()
@Controller('calendar')
export class CalendarController {
  constructor(private readonly calendar: CalendarService) {}

  @Get()
  @ApiOperation({
    summary: 'Task due dates and milestones you can see, for up to 62 days',
  })
  items(
    @CurrentUser() actor: AuthUser,
    @Query() query: CalendarQuery,
  ): Promise<CalendarItem[]> {
    return this.calendar.items(actor, query);
  }
}

/** Labels belong to a project. Everyone in it sees them; the Admin manages them. */
@ApiTags('Labels')
@ApiBearerAuth()
@Controller()
export class LabelsController {
  constructor(private readonly extras: TaskExtrasService) {}

  @Get('projects/:projectId/labels')
  @ApiOperation({ summary: "A project's labels" })
  list(
    @CurrentUser() actor: AuthUser,
    @Param('projectId', ParseUUIDPipe) projectId: string,
  ): Promise<LabelView[]> {
    return this.extras.listLabels(actor, projectId);
  }

  @Roles('ADMIN')
  @Post('projects/:projectId/labels')
  @ApiOperation({ summary: 'Add a label (Admin)' })
  create(
    @CurrentUser() actor: AuthUser,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() dto: LabelDto,
  ): Promise<LabelView[]> {
    return this.extras.createLabel(actor, projectId, dto);
  }

  @Roles('ADMIN')
  @Patch('labels/:id')
  @ApiOperation({ summary: 'Rename or recolour a label (Admin)' })
  update(
    @CurrentUser() actor: AuthUser,
    @Id() id: string,
    @Body() dto: LabelDto,
  ): Promise<LabelView[]> {
    return this.extras.updateLabel(actor, id, dto);
  }

  @Roles('ADMIN')
  @Delete('labels/:id')
  @ApiOperation({
    summary: 'Delete a label (removes it from its tasks; Admin)',
  })
  remove(
    @CurrentUser() actor: AuthUser,
    @Id() id: string,
  ): Promise<LabelView[]> {
    return this.extras.deleteLabel(actor, id);
  }
}
