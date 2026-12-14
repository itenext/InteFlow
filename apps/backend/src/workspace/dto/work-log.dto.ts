import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsInt,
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
  DATE_ONLY,
  emptyToNull,
  trim,
  trimOrNull,
} from '../../projects/dto/transforms.js';

const DATE_MESSAGE = { message: 'Use the date format YYYY-MM-DD' };

class WorkLogTextDto {
  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(4000)
  completed?: string | null;

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(4000)
  nextSteps?: string | null;

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(4000)
  blockers?: string | null;

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_, v) => v !== null)
  @IsUUID()
  taskId?: string | null;
}

export class CreateWorkLogDto extends WorkLogTextDto {
  @ApiProperty({ example: '2026-12-14' })
  @Matches(DATE_ONLY, DATE_MESSAGE)
  workDate!: string;

  @ApiProperty()
  @IsUUID()
  projectId!: string;

  @ApiProperty({ example: 'Built the sign-in page layout.' })
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(4000)
  summary!: string;

  @ApiProperty({ minimum: 1, maximum: 1440, example: 90 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1440)
  minutesSpent!: number;
}

export class UpdateWorkLogDto extends WorkLogTextDto {
  @ApiProperty({ required: false })
  @ValidateIf((_, v) => v !== undefined)
  @Matches(DATE_ONLY, DATE_MESSAGE)
  workDate?: string;

  @ApiProperty({ required: false })
  @ValidateIf((_, v) => v !== undefined)
  @IsUUID()
  projectId?: string;

  @ApiProperty({ required: false })
  @ValidateIf((_, v) => v !== undefined)
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(4000)
  summary?: string;

  @ApiProperty({ required: false })
  @ValidateIf((_, v) => v !== undefined)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1440)
  minutesSpent?: number;
}

export class ListWorkLogsQuery {
  @ApiProperty({ required: false, description: 'Admin only: one person' })
  @IsOptional()
  @IsUUID()
  userId?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsUUID()
  projectId?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @Matches(DATE_ONLY, DATE_MESSAGE)
  from?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @Matches(DATE_ONLY, DATE_MESSAGE)
  to?: string;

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

export class TotalsQuery {
  @ApiProperty({ example: '2026-12-08' })
  @Matches(DATE_ONLY, DATE_MESSAGE)
  from!: string;

  @ApiProperty({ example: '2026-12-14' })
  @Matches(DATE_ONLY, DATE_MESSAGE)
  to!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsUUID()
  projectId?: string;
}
