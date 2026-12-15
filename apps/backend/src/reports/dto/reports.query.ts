import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsUUID,
  Matches,
  Max,
  Min,
} from 'class-validator';
import {
  MY_TASK_VIEWS,
  REPORT_TASK_VIEWS,
  type MyTaskView,
  type Priority,
  type ReportTaskView,
  type TaskStatus,
} from '@inteflow/shared';
import { PRIORITIES } from '../../projects/dto/create-project.dto.js';
import { DATE_ONLY } from '../../projects/dto/transforms.js';
import { TASK_STATUSES } from '../../tasks/dto/list-tasks.query.js';

const DATE_MESSAGE = { message: 'Use a date like 2026-12-31.' };

/** `format=csv` downloads the report as a CSV file instead of JSON. */
export class FormatQuery {
  @ApiProperty({ required: false, enum: ['json', 'csv'] })
  @IsOptional()
  @IsIn(['json', 'csv'])
  format?: 'json' | 'csv';
}

export class PeriodQuery extends FormatQuery {
  @ApiProperty({
    required: false,
    description: 'YYYY-MM-DD; default 30 days ago',
  })
  @IsOptional()
  @Matches(DATE_ONLY, DATE_MESSAGE)
  from?: string;

  @ApiProperty({ required: false, description: 'YYYY-MM-DD; default today' })
  @IsOptional()
  @Matches(DATE_ONLY, DATE_MESSAGE)
  to?: string;
}

export class ProjectProgressQuery extends FormatQuery {
  @ApiProperty({ required: false, enum: ['true', 'false'] })
  @IsOptional()
  @IsIn(['true', 'false'])
  includeArchived?: 'true' | 'false';
}

export class TaskReportQuery extends FormatQuery {
  @ApiProperty({ required: false, enum: REPORT_TASK_VIEWS })
  @IsOptional()
  @IsIn(REPORT_TASK_VIEWS)
  view?: ReportTaskView;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsUUID()
  projectId?: string;

  @ApiProperty({ required: false, enum: TASK_STATUSES })
  @IsOptional()
  @IsIn(TASK_STATUSES)
  status?: TaskStatus;

  @ApiProperty({ required: false, enum: PRIORITIES })
  @IsOptional()
  @IsIn(PRIORITIES)
  priority?: Priority;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsUUID()
  assigneeId?: string;

  @ApiProperty({ required: false, description: 'Due on or after (YYYY-MM-DD)' })
  @IsOptional()
  @Matches(DATE_ONLY, DATE_MESSAGE)
  dueFrom?: string;

  @ApiProperty({ required: false, description: 'Due on or before' })
  @IsOptional()
  @Matches(DATE_ONLY, DATE_MESSAGE)
  dueTo?: string;

  @ApiProperty({
    required: false,
    description: 'Completed on or after (organisation timezone)',
  })
  @IsOptional()
  @Matches(DATE_ONLY, DATE_MESSAGE)
  completedFrom?: string;

  @ApiProperty({ required: false, description: 'Completed on or before' })
  @IsOptional()
  @Matches(DATE_ONLY, DATE_MESSAGE)
  completedTo?: string;

  @ApiProperty({ required: false, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiProperty({ required: false, default: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  pageSize?: number;
}

export class WorkLogReportQuery extends PeriodQuery {
  @ApiProperty({ required: false, description: 'Admin only: one person' })
  @IsOptional()
  @IsUUID()
  userId?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsUUID()
  projectId?: string;
}

export class TrendQuery extends FormatQuery {
  @ApiProperty({ required: false, default: 12, minimum: 4, maximum: 52 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(4)
  @Max(52)
  weeks?: number;
}

export class MyActivityQuery extends PeriodQuery {
  @ApiProperty({
    required: false,
    description: 'Admin only: another person’s activity',
  })
  @IsOptional()
  @IsUUID()
  userId?: string;
}

export class MyTasksQuery extends FormatQuery {
  @ApiProperty({ required: false, enum: MY_TASK_VIEWS, default: 'pending' })
  @IsOptional()
  @IsIn(MY_TASK_VIEWS)
  view?: MyTaskView;

  @ApiProperty({ required: false, description: 'Admin only: another person' })
  @IsOptional()
  @IsUUID()
  userId?: string;
}
