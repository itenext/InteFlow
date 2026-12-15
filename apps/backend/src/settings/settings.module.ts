import { Module } from '@nestjs/common';
import { TasksModule } from '../tasks/tasks.module.js';
import {
  AuditLogsController,
  SettingsController,
} from './settings.controller.js';
import { SettingsService } from './settings.service.js';

/** Application settings and the audit history (Admin). */
@Module({
  imports: [TasksModule],
  controllers: [SettingsController, AuditLogsController],
  providers: [SettingsService],
})
export class SettingsModule {}
