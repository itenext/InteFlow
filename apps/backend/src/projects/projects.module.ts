import { Module } from '@nestjs/common';
import { MilestonesService } from './milestones.service.js';
import { ProjectAccessService } from './project-access.service.js';
import { ProjectActivityService } from './project-activity.service.js';
import { ProjectMembersService } from './project-members.service.js';
import { ProjectsController } from './projects.controller.js';
import { ProjectsService } from './projects.service.js';

@Module({
  controllers: [ProjectsController],
  providers: [
    ProjectAccessService,
    ProjectsService,
    ProjectMembersService,
    MilestonesService,
    ProjectActivityService,
  ],
  exports: [ProjectAccessService],
})
export class ProjectsModule {}
