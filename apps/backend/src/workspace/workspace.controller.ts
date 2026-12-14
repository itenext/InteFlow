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
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type {
  ApiSuccess,
  DashboardSummary,
  WorkLogTotal,
  WorkLogView,
} from '@inteflow/shared';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { DashboardService } from './dashboard.service.js';
import {
  CreateWorkLogDto,
  ListWorkLogsQuery,
  TotalsQuery,
  UpdateWorkLogDto,
} from './dto/work-log.dto.js';
import { WorkLogsService } from './work-logs.service.js';

@ApiTags('Work logs')
@ApiBearerAuth()
@Controller('work-logs')
export class WorkLogsController {
  constructor(private readonly logs: WorkLogsService) {}

  @Get()
  @ApiOperation({
    summary: 'Work logs (Team Member: own; Admin: everyone, filterable)',
  })
  list(
    @CurrentUser() actor: AuthUser,
    @Query() query: ListWorkLogsQuery,
  ): Promise<ApiSuccess<WorkLogView[]>> {
    return this.logs.list(actor, query);
  }

  @Roles('ADMIN')
  @Get('totals')
  @ApiOperation({ summary: 'Time per person for a period (Admin)' })
  totals(@Query() query: TotalsQuery): Promise<WorkLogTotal[]> {
    return this.logs.totals(query);
  }

  @Post()
  @ApiOperation({
    summary: 'Log your own work',
    description:
      'For today or the previous 7 days, on a project you belong to. Never changes a task.',
  })
  create(
    @CurrentUser() actor: AuthUser,
    @Body() dto: CreateWorkLogDto,
  ): Promise<WorkLogView> {
    return this.logs.create(actor, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edit your own log (within 7 days)' })
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateWorkLogDto,
  ): Promise<WorkLogView> {
    return this.logs.update(actor, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete your own log (within 7 days)' })
  remove(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.logs.remove(actor, id);
  }
}

@ApiTags('Dashboard')
@ApiBearerAuth()
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get()
  @ApiOperation({ summary: 'Dashboard numbers for the signed-in user' })
  summary(@CurrentUser() actor: AuthUser): Promise<DashboardSummary> {
    return this.dashboard.summary(actor);
  }
}
