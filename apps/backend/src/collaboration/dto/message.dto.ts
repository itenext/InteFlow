import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { MESSAGE_MAX_LENGTH } from '@inteflow/shared';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { trim } from '../../projects/dto/transforms.js';

export class OpenDirectDto {
  @ApiProperty({ description: 'The other person' })
  @IsUUID()
  userId!: string;
}

export class SendMessageDto {
  @ApiProperty({ required: false, default: '' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(MESSAGE_MAX_LENGTH, {
    message: `Messages can be at most ${MESSAGE_MAX_LENGTH} characters.`,
  })
  body?: string;

  @ApiProperty({
    required: false,
    type: [String],
    description: 'Files uploaded with ownerType MESSAGE',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsUUID('all', { each: true })
  attachmentIds?: string[];
}

export class ListMessagesQuery {
  @ApiProperty({
    required: false,
    description: 'Older messages: the page before this message id',
  })
  @IsOptional()
  @IsUUID()
  before?: string;

  @ApiProperty({
    required: false,
    description:
      'Catch-up after reconnecting: messages created after this time',
  })
  @IsOptional()
  @IsISO8601()
  after?: string;

  @ApiProperty({ required: false, default: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}
