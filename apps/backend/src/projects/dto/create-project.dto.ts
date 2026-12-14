import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  PROJECT_KEY_PATTERN,
  type Priority,
  type ProjectStatus,
} from '@inteflow/shared';
import { DATE_ONLY, emptyToNull, trim, trimOrNull } from './transforms.js';

export const PRIORITIES: Priority[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
/** Statuses that can be set directly. ARCHIVED goes through archive/unarchive. */
export const EDITABLE_STATUSES: ProjectStatus[] = [
  'PLANNED',
  'ACTIVE',
  'ON_HOLD',
  'COMPLETED',
];

export class CreateProjectDto {
  @ApiProperty({ example: 'Website Redesign' })
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @ApiProperty({
    example: 'WEB',
    description:
      '2-10 upper-case letters or digits, starting with a letter. Cannot be changed later.',
  })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsString()
  @Matches(PROJECT_KEY_PATTERN, {
    message:
      'Key must be 2-10 letters or digits and start with a letter (e.g. WEB)',
  })
  key!: string;

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(5000)
  description?: string | null;

  @ApiProperty({ description: 'Active user who owns the project' })
  @IsUUID()
  ownerId!: string;

  @ApiProperty({ required: false, enum: PRIORITIES, default: 'MEDIUM' })
  @IsOptional()
  @IsIn(PRIORITIES)
  priority?: Priority;

  @ApiProperty({ required: false, enum: EDITABLE_STATUSES, default: 'PLANNED' })
  @IsOptional()
  @IsIn(EDITABLE_STATUSES)
  status?: ProjectStatus;

  @ApiProperty({ required: false, nullable: true, example: '2026-12-15' })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_, value) => value !== null)
  @Matches(DATE_ONLY, { message: 'Use the date format YYYY-MM-DD' })
  startDate?: string | null;

  @ApiProperty({ required: false, nullable: true, example: '2027-03-31' })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_, value) => value !== null)
  @Matches(DATE_ONLY, { message: 'Use the date format YYYY-MM-DD' })
  targetDate?: string | null;

  @ApiProperty({
    required: false,
    type: [String],
    description: 'Initial members besides the owner',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsUUID('all', { each: true })
  memberIds?: string[];
}
