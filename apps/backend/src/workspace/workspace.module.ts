import { Module } from '@nestjs/common';
import { ProjectsModule } from '../projects/projects.module.js';
import { TasksModule } from '../tasks/tasks.module.js';
import { DashboardService } from './dashboard.service.js';
import { WorkLogsService } from './work-logs.service.js';
import {
  DashboardController,
  WorkLogsController,
} from './workspace.controller.js';

/** The Team Member workspace: work logs and dashboard numbers. */
@Module({
  imports: [ProjectsModule, TasksModule],
  controllers: [WorkLogsController, DashboardController],
  providers: [WorkLogsService, DashboardService],
})
export class WorkspaceModule {}
