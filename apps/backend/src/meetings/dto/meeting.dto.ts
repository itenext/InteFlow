import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  MEETING_ACTION_MAX,
  MEETING_AGENDA_MAX,
  MEETING_MAX_ATTENDEES,
  MEETING_MINUTES_MAX,
  MEETING_TITLE_MAX,
} from '@inteflow/shared';
import {
  DATE_ONLY,
  emptyToNull,
  trim,
  trimOrNull,
} from '../../projects/dto/transforms.js';

const HTTPS_ONLY = {
  protocols: ['https'],
  require_protocol: true,
  require_valid_protocol: true,
};
const HTTPS_MESSAGE = {
  message: 'Paste the full meeting link, starting with https://',
};

/** Fields of a new meeting. Editing sends any of them. */
export class MeetingFieldsDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1, { message: 'Give the meeting a title.' })
  @MaxLength(MEETING_TITLE_MAX)
  title?: string;

  @ApiProperty({ required: false, description: 'Plain text, line breaks kept' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(MEETING_AGENDA_MAX)
  agenda?: string;

  @ApiProperty({ required: false, example: '2026-12-18T10:00:00.000Z' })
  @IsOptional()
  @IsISO8601({ strict: true })
  startsAt?: string;

  @ApiProperty({ required: false, example: '2026-12-18T10:30:00.000Z' })
  @IsOptional()
  @IsISO8601({ strict: true })
  endsAt?: string;

  @ApiProperty({
    required: false,
    nullable: true,
    description: 'Google Meet, Zoom, Teams... (https only)',
  })
  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, value) => value !== null)
  @IsUrl(HTTPS_ONLY, HTTPS_MESSAGE)
  @MaxLength(500)
  videoUrl?: string | null;

  @ApiProperty({
    required: false,
    type: [String],
    description: 'Everyone invited (the organizer is added by the server)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MEETING_MAX_ATTENDEES)
  @IsUUID('all', { each: true })
  attendeeIds?: string[];
}

export class CreateMeetingDto {
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(1, { message: 'Give the meeting a title.' })
  @MaxLength(MEETING_TITLE_MAX)
  title!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(MEETING_AGENDA_MAX)
  agenda?: string;

  @ApiProperty({ example: '2026-12-18T10:00:00.000Z' })
  @IsISO8601({ strict: true })
  startsAt!: string;

  @ApiProperty({ example: '2026-12-18T10:30:00.000Z' })
  @IsISO8601({ strict: true })
  endsAt!: string;

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, value) => value !== null)
  @IsUrl(HTTPS_ONLY, HTTPS_MESSAGE)
  @MaxLength(500)
  videoUrl?: string | null;

  @ApiProperty({ required: false, type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MEETING_MAX_ATTENDEES)
  @IsUUID('all', { each: true })
  attendeeIds?: string[];

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_, value) => value !== null)
  @IsUUID()
  projectId?: string | null;
}

export class UpdateMeetingDto extends MeetingFieldsDto {}

export class ListMeetingsQuery {
  @ApiProperty({
    required: false,
    enum: ['upcoming', 'past'],
    description: 'Default upcoming. Ignored when from/to are given.',
  })
  @IsOptional()
  @IsIn(['upcoming', 'past'])
  range?: 'upcoming' | 'past';

  @ApiProperty({ required: false, description: 'ISO time (calendar)' })
  @IsOptional()
  @IsISO8601()
  from?: string;

  @ApiProperty({ required: false, description: 'ISO time (calendar)' })
  @IsOptional()
  @IsISO8601()
  to?: string;
}

export class MeetingPeopleQuery {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsUUID()
  projectId?: string;
}

export class RespondDto {
  @ApiProperty({ enum: ['ACCEPTED', 'DECLINED'] })
  @IsIn(['ACCEPTED', 'DECLINED'])
  response!: 'ACCEPTED' | 'DECLINED';
}

export class MinutesDto {
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MaxLength(MEETING_MINUTES_MAX)
  minutes!: string;
}

export class CreateActionItemDto {
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(1, { message: 'Write the action item.' })
  @MaxLength(MEETING_ACTION_MAX)
  text!: string;

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_, value) => value !== null)
  @IsUUID()
  assigneeId?: string | null;

  @ApiProperty({ required: false, nullable: true, example: '2026-12-20' })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_, value) => value !== null)
  @Matches(DATE_ONLY, { message: 'Use the date format YYYY-MM-DD' })
  dueDate?: string | null;
}

export class CreateTaskFromActionDto {
  @ApiProperty({
    required: false,
    description: "Needed when the meeting has no project; else the meeting's",
  })
  @IsOptional()
  @IsUUID()
  projectId?: string;
}
