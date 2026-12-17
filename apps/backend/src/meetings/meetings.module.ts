import { Module } from '@nestjs/common';
import { ProjectsModule } from '../projects/projects.module.js';
import { TasksModule } from '../tasks/tasks.module.js';
import { MeetingRemindersService } from './meeting-reminders.service.js';
import { MeetingsController } from './meetings.controller.js';
import { MeetingsService } from './meetings.service.js';

/** Meetings with a pasted video link, minutes and action items. */
@Module({
  imports: [ProjectsModule, TasksModule],
  controllers: [MeetingsController],
  providers: [MeetingsService, MeetingRemindersService],
  exports: [MeetingsService],
})
export class MeetingsModule {}
