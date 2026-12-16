import { Module } from '@nestjs/common';
import { ProjectsModule } from '../projects/projects.module.js';
import { CalendarService } from './calendar.service.js';
import { OrgClockService } from './org-clock.service.js';
import { TaskAccessService } from './task-access.service.js';
import { TaskDiscussionService } from './task-discussion.service.js';
import { TaskExtrasService } from './task-extras.service.js';
import { TaskRemindersService } from './task-reminders.service.js';
import { TaskWorkflowService } from './task-workflow.service.js';
import {
  CalendarController,
  LabelsController,
  TasksController,
} from './tasks.controller.js';
import { TasksService } from './tasks.service.js';

@Module({
  imports: [ProjectsModule],
  controllers: [TasksController, CalendarController, LabelsController],
  providers: [
    TaskAccessService,
    TasksService,
    TaskWorkflowService,
    TaskDiscussionService,
    TaskExtrasService,
    CalendarService,
    OrgClockService,
    TaskRemindersService,
  ],
  exports: [OrgClockService, TaskAccessService, TasksService],
})
export class TasksModule {}
