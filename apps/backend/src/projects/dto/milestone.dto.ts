import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import type { MilestoneStatus } from '@inteflow/shared';
import { DATE_ONLY, emptyToNull, trim, trimOrNull } from './transforms.js';

export const MILESTONE_STATUSES: MilestoneStatus[] = [
  'PLANNED',
  'IN_PROGRESS',
  'COMPLETED',
];

export class CreateMilestoneDto {
  @ApiProperty({ example: 'Design sign-off' })
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  title!: string;

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @ApiProperty({ required: false, nullable: true, example: '2027-01-31' })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_, value) => value !== null)
  @Matches(DATE_ONLY, { message: 'Use the date format YYYY-MM-DD' })
  dueDate?: string | null;

  @ApiProperty({ required: false, enum: MILESTONE_STATUSES })
  @IsOptional()
  @IsIn(MILESTONE_STATUSES)
  status?: MilestoneStatus;
}

export class UpdateMilestoneDto {
  @ApiProperty({ required: false })
  @ValidateIf((_, value) => value !== undefined)
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  title?: string;

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_, value) => value !== null)
  @Matches(DATE_ONLY, { message: 'Use the date format YYYY-MM-DD' })
  dueDate?: string | null;

  @ApiProperty({ required: false, enum: MILESTONE_STATUSES })
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(MILESTONE_STATUSES)
  status?: MilestoneStatus;
}
