import path from 'node:path';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { AuthModule } from './auth/auth.module.js';
import { CollaborationModule } from './collaboration/collaboration.module.js';
import { AuditModule } from './common/audit/audit.module.js';
import {
  AppThrottlerGuard,
  isLoginRoute,
} from './common/throttling/app-throttler.guard.js';
import { validateEnv, type Env } from './config/env.validation.js';
import { DatabaseModule } from './database/database.module.js';
import { DocsModule } from './docs/docs.module.js';
import { HealthModule } from './health/health.module.js';
import { MeetingsModule } from './meetings/meetings.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { ProjectsModule } from './projects/projects.module.js';
import { RealtimeModule } from './realtime/realtime.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { SearchModule } from './search/search.module.js';
import { SettingsModule } from './settings/settings.module.js';
import { StorageModule } from './storage/storage.module.js';
import { TasksModule } from './tasks/tasks.module.js';
import { WorkspaceModule } from './workspace/workspace.module.js';
import { UsersModule } from './users/users.module.js';

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      // One .env file at the repository root. In production, real
      // environment variables are used and this file does not exist.
      envFilePath: path.resolve(import.meta.dirname, '../../../.env'),
      validate: validateEnv,
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => [
        // General limit for every route.
        { name: 'default', ttl: 60_000, limit: 300 },
        // Strict limit for sign-in attempts only.
        {
          name: 'login',
          ttl: FIFTEEN_MINUTES_MS,
          limit: config.get('LOGIN_RATE_LIMIT', { infer: true }),
          skipIf: (context) => !isLoginRoute(context),
        },
      ],
    }),
    DatabaseModule,
    AuditModule,
    HealthModule,
    AuthModule,
    RealtimeModule,
    NotificationsModule,
    StorageModule,
    UsersModule,
    ProjectsModule,
    TasksModule,
    WorkspaceModule,
    CollaborationModule,
    MeetingsModule,
    DocsModule,
    SearchModule,
    ReportsModule,
    SettingsModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: AppThrottlerGuard }],
})
export class AppModule {}
