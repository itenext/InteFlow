import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import type { Priority, ProjectStatus } from '@inteflow/shared';
import { EDITABLE_STATUSES, PRIORITIES } from './create-project.dto.js';
import { trim } from './transforms.js';

export const PROJECT_SORTS = [
  'updated',
  'name',
  'targetDate',
  'priority',
  'created',
] as const;
export type ProjectSort = (typeof PROJECT_SORTS)[number];

export class ListProjectsQuery {
  @ApiProperty({ required: false, description: 'Matches name or key' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiProperty({ required: false, enum: EDITABLE_STATUSES })
  @IsOptional()
  @IsIn(EDITABLE_STATUSES)
  status?: ProjectStatus;

  @ApiProperty({ required: false, enum: PRIORITIES })
  @IsOptional()
  @IsIn(PRIORITIES)
  priority?: Priority;

  @ApiProperty({
    required: false,
    enum: ['exclude', 'only', 'include'],
    default: 'exclude',
    description: 'Archived projects are hidden unless asked for',
  })
  @IsOptional()
  @IsIn(['exclude', 'only', 'include'])
  archived?: 'exclude' | 'only' | 'include';

  @ApiProperty({ required: false, enum: PROJECT_SORTS, default: 'updated' })
  @IsOptional()
  @IsIn(PROJECT_SORTS)
  sort?: ProjectSort;

  @ApiProperty({ required: false, enum: ['asc', 'desc'] })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  order?: 'asc' | 'desc';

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

export class PageQuery {
  @ApiProperty({ required: false, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiProperty({ required: false, default: 30 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}
