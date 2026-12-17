import { Module } from '@nestjs/common';
import { ProjectsModule } from '../projects/projects.module.js';
import { TasksModule } from '../tasks/tasks.module.js';
import { AnnouncementsService } from './announcements.service.js';
import { AttachmentsService } from './attachments.service.js';
import {
  AnnouncementsController,
  AttachmentsController,
  MessagesController,
  UnreadCountsController,
} from './collaboration.controller.js';
import { ConversationAccessService } from './conversation-access.service.js';
import { MaintenanceService } from './maintenance.service.js';
import { MessagesService } from './messages.service.js';

/** Stage 6: messages, announcements and files. */
@Module({
  imports: [ProjectsModule, TasksModule],
  controllers: [
    MessagesController,
    AnnouncementsController,
    AttachmentsController,
    UnreadCountsController,
  ],
  providers: [
    ConversationAccessService,
    MessagesService,
    AnnouncementsService,
    AttachmentsService,
    MaintenanceService,
  ],
  exports: [ConversationAccessService],
})
export class CollaborationModule {}
