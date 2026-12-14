import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ANNOUNCEMENT_STATUSES,
  type AnnouncementStatus,
} from '@inteflow/shared';
import {
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { emptyToNull, trim } from '../../projects/dto/transforms.js';

export class CreateAnnouncementDto {
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(3, { message: 'The title needs at least 3 characters.' })
  @MaxLength(150)
  title!: string;

  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(1, { message: 'Write the announcement.' })
  @MaxLength(10000)
  body!: string;

  @ApiProperty({
    required: false,
    nullable: true,
    description: 'When it stops showing to the team (ISO time)',
  })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_, v) => v !== null)
  @IsISO8601()
  expiresAt?: string | null;
}

export class UpdateAnnouncementDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(3, { message: 'The title needs at least 3 characters.' })
  @MaxLength(150)
  title?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1, { message: 'Write the announcement.' })
  @MaxLength(10000)
  body?: string;

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_, v) => v !== null)
  @IsISO8601()
  expiresAt?: string | null;
}

export class ListAnnouncementsQuery {
  @ApiProperty({ required: false, enum: ANNOUNCEMENT_STATUSES })
  @IsOptional()
  @IsIn(ANNOUNCEMENT_STATUSES)
  status?: AnnouncementStatus;
}
