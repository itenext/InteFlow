import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import type { Priority, ProjectStatus } from '@inteflow/shared';
import { EDITABLE_STATUSES, PRIORITIES } from './create-project.dto.js';
import { DATE_ONLY, emptyToNull, trim, trimOrNull } from './transforms.js';

/** Every field is optional. The key cannot be changed. */
export class UpdateProjectDto {
  @ApiProperty({ required: false })
  @ValidateIf((_, value) => value !== undefined)
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(5000)
  description?: string | null;

  @ApiProperty({ required: false })
  @ValidateIf((_, value) => value !== undefined)
  @IsUUID()
  ownerId?: string;

  @ApiProperty({ required: false, enum: PRIORITIES })
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(PRIORITIES)
  priority?: Priority;

  @ApiProperty({ required: false, enum: EDITABLE_STATUSES })
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(EDITABLE_STATUSES)
  status?: ProjectStatus;

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_, value) => value !== null)
  @Matches(DATE_ONLY, { message: 'Use the date format YYYY-MM-DD' })
  startDate?: string | null;

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_, value) => value !== null)
  @Matches(DATE_ONLY, { message: 'Use the date format YYYY-MM-DD' })
  targetDate?: string | null;
}
