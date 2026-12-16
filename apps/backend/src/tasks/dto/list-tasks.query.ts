import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import type { Priority, TaskStatus } from '@inteflow/shared';
import { PRIORITIES } from '../../projects/dto/create-project.dto.js';
import { DATE_ONLY, trim } from '../../projects/dto/transforms.js';

export const TASK_STATUSES: TaskStatus[] = [
  'TODO',
  'IN_PROGRESS',
  'ON_HOLD',
  'IN_REVIEW',
  'REVISION_REQUIRED',
  'COMPLETED',
];
export const TASK_SORTS = ['updated', 'due', 'priority', 'created'] as const;
export type TaskSort = (typeof TASK_SORTS)[number];

export class ListTasksQuery {
  @ApiProperty({
    required: false,
    description: 'Matches title or ref (WEB-12)',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsUUID()
  projectId?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsUUID()
  milestoneId?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsUUID()
  labelId?: string;

  @ApiProperty({ required: false, enum: TASK_STATUSES })
  @IsOptional()
  @IsIn(TASK_STATUSES)
  status?: TaskStatus;

  @ApiProperty({
    required: false,
    enum: ['open', 'all'],
    description: 'open = everything except Completed',
  })
  @IsOptional()
  @IsIn(['open', 'all'])
  scope?: 'open' | 'all';

  @ApiProperty({ required: false, enum: PRIORITIES })
  @IsOptional()
  @IsIn(PRIORITIES)
  priority?: Priority;

  @ApiProperty({ required: false, description: 'A user id, or "me"' })
  @IsOptional()
  @Matches(/^(me|[0-9a-f-]{36})$/i, {
    message: 'assigneeId must be a user id or "me"',
  })
  assigneeId?: string;

  @ApiProperty({ required: false, enum: ['true'] })
  @IsOptional()
  @IsIn(['true', 'false'])
  overdue?: 'true' | 'false';

  @ApiProperty({ required: false, enum: TASK_SORTS, default: 'updated' })
  @IsOptional()
  @IsIn(TASK_SORTS)
  sort?: TaskSort;

  @ApiProperty({ required: false, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiProperty({ required: false, default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}

export class CalendarQuery {
  @ApiProperty({ example: '2026-12-01' })
  @Matches(DATE_ONLY, { message: 'Use the date format YYYY-MM-DD' })
  from!: string;

  @ApiProperty({ example: '2026-12-31' })
  @Matches(DATE_ONLY, { message: 'Use the date format YYYY-MM-DD' })
  to!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsUUID()
  projectId?: string;
}
