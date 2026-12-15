import {
  Body,
  Controller,
  Get,
  Patch,
  Query,
  StreamableFile,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type {
  ApiSuccess,
  AuditLogView,
  OrganizationSettingsView,
} from '@inteflow/shared';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { csvFile, toCsv } from '../reports/csv.js';
import { OrgClockService } from '../tasks/org-clock.service.js';
import { ListAuditLogsQuery, UpdateSettingsDto } from './dto/settings.dto.js';
import { SettingsService } from './settings.service.js';

@ApiTags('Settings')
@ApiBearerAuth()
@Controller('settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  @ApiOperation({ summary: 'Application settings' })
  get(): Promise<OrganizationSettingsView> {
    return this.settings.get();
  }

  @Roles('ADMIN')
  @Patch()
  @ApiOperation({
    summary: 'Change the organisation name or default timezone (Admin)',
    description:
      'The active-account limit (10) is fixed by the approved scope and cannot be changed here.',
  })
  update(
    @CurrentUser() actor: AuthUser,
    @Body() dto: UpdateSettingsDto,
  ): Promise<OrganizationSettingsView> {
    return this.settings.update(actor, dto);
  }
}

@ApiTags('Settings')
@ApiBearerAuth()
@Controller('audit-logs')
export class AuditLogsController {
  constructor(
    private readonly settings: SettingsService,
    private readonly clock: OrgClockService,
  ) {}

  @Roles('ADMIN')
  @Get()
  @ApiOperation({
    summary: 'Audit history, newest first (Admin)',
    description:
      'Filter by category, person, project and dates. Add format=csv to download (up to 10,000 entries).',
  })
  async list(
    @Query() query: ListAuditLogsQuery,
  ): Promise<ApiSuccess<AuditLogView[]> | StreamableFile> {
    if (query.format !== 'csv') return this.settings.auditLogs(query);
    const [rows, timezone, today] = await Promise.all([
      this.settings.allAuditLogs(query),
      this.clock.timezone(),
      this.clock.today(),
    ]);
    const time = new Intl.DateTimeFormat('sv-SE', {
      timeZone: timezone,
      dateStyle: 'short',
      timeStyle: 'medium',
    });
    return csvFile(
      `audit-history-${today}`,
      toCsv(
        ['When', 'Who', 'Action', 'Summary', 'Project', 'IP address'],
        rows.map((r) => [
          time.format(new Date(r.createdAt)),
          r.actor?.name ?? 'System',
          r.action,
          r.summary,
          r.project?.name ?? '',
          r.ip,
        ]),
      ),
    );
  }
}
