import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  LABELS_PER_TASK_MAX,
  TaskRecurrence,
  type Priority,
} from '@inteflow/shared';
import { PRIORITIES } from '../../projects/dto/create-project.dto.js';
import {
  DATE_ONLY,
  emptyToNull,
  trim,
  trimOrNull,
} from '../../projects/dto/transforms.js';

const DATE_MESSAGE = { message: 'Use the date format YYYY-MM-DD' };

/** Fields shared by create and edit. Status is never here: see the workflow. */
export class TaskFieldsDto {
  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(10000)
  description?: string | null;

  @ApiProperty({ required: false, enum: PRIORITIES })
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(PRIORITIES)
  priority?: Priority;

  @ApiProperty({ required: false, nullable: true, example: '2026-12-15' })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_, value) => value !== null)
  @Matches(DATE_ONLY, DATE_MESSAGE)
  startDate?: string | null;

  @ApiProperty({ required: false, nullable: true, example: '2026-12-20' })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_, value) => value !== null)
  @Matches(DATE_ONLY, DATE_MESSAGE)
  dueDate?: string | null;

  @ApiProperty({ required: false, nullable: true, example: 6.5 })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_, value) => value !== null)
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.25)
  @Max(9999)
  estimateHours?: number | null;

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_, value) => value !== null)
  @IsUUID()
  milestoneId?: string | null;

  @ApiProperty({
    required: false,
    nullable: true,
    enum: Object.values(TaskRecurrence),
    description: 'Repeats when approved. Needs a due date.',
  })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_, value) => value !== null)
  @IsIn(Object.values(TaskRecurrence))
  recurrence?: TaskRecurrence | null;
}

export class CreateTaskDto extends TaskFieldsDto {
  @ApiProperty()
  @IsUUID()
  projectId!: string;

  @ApiProperty({ example: 'Design the home page' })
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title!: string;

  @ApiProperty({
    required: false,
    type: [String],
    description: 'Team Members of the project',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(9)
  @IsUUID('all', { each: true })
  assigneeIds?: string[];

  @ApiProperty({
    required: false,
    type: [String],
    description: 'Labels of the project',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(LABELS_PER_TASK_MAX)
  @IsUUID('all', { each: true })
  labelIds?: string[];
}

export class UpdateTaskDto extends TaskFieldsDto {
  @ApiProperty({ required: false })
  @ValidateIf((_, value) => value !== undefined)
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title?: string;
}

export class SetAssigneesDto {
  @ApiProperty({ type: [String], description: 'The full list of assignees' })
  @IsArray()
  @ArrayMaxSize(9)
  @IsUUID('all', { each: true })
  userIds!: string[];
}
