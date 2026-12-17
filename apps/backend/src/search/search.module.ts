import { Module } from '@nestjs/common';
import { CollaborationModule } from '../collaboration/collaboration.module.js';
import { DocsModule } from '../docs/docs.module.js';
import { MeetingsModule } from '../meetings/meetings.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { TasksModule } from '../tasks/tasks.module.js';
import { SearchController } from './search.controller.js';
import { SearchService } from './search.service.js';

/** Global search (Ctrl+K) over everything a person can already open. */
@Module({
  imports: [
    ProjectsModule,
    TasksModule,
    CollaborationModule,
    DocsModule,
    MeetingsModule,
  ],
  controllers: [SearchController],
  providers: [SearchService],
})
export class SearchModule {}
