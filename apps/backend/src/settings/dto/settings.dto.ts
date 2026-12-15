import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsTimeZone,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { AUDIT_CATEGORIES, type AuditCategory } from '@inteflow/shared';
import { DATE_ONLY, trim } from '../../projects/dto/transforms.js';

const DATE_MESSAGE = { message: 'Use a date like 2026-12-31.' };

export class UpdateSettingsDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  organizationName?: string;

  @ApiProperty({ required: false, example: 'Asia/Kolkata' })
  @IsOptional()
  @IsTimeZone({ message: 'Choose a valid timezone, e.g. Asia/Kolkata.' })
  defaultTimezone?: string;
}

export class ListAuditLogsQuery {
  @ApiProperty({ required: false, enum: AUDIT_CATEGORIES })
  @IsOptional()
  @IsIn(AUDIT_CATEGORIES)
  category?: AuditCategory;

  @ApiProperty({ required: false, description: 'Who did it' })
  @IsOptional()
  @IsUUID()
  actorId?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsUUID()
  projectId?: string;

  @ApiProperty({ required: false, description: 'YYYY-MM-DD' })
  @IsOptional()
  @Matches(DATE_ONLY, DATE_MESSAGE)
  from?: string;

  @ApiProperty({ required: false, description: 'YYYY-MM-DD' })
  @IsOptional()
  @Matches(DATE_ONLY, DATE_MESSAGE)
  to?: string;

  @ApiProperty({ required: false, enum: ['json', 'csv'] })
  @IsOptional()
  @IsIn(['json', 'csv'])
  format?: 'json' | 'csv';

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
