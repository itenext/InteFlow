import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  MAX_MENTIONS,
  MESSAGE_MAX_LENGTH,
  REACTION_EMOJIS,
} from '@inteflow/shared';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsISO8601,
  IsIn,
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

  @ApiProperty({
    required: false,
    description: 'Reply in the thread of this top-level message',
  })
  @IsOptional()
  @IsUUID()
  parentId?: string;

  @ApiProperty({
    required: false,
    type: [String],
    description:
      'People @mentioned in the body. Anyone who cannot see the conversation is dropped.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_MENTIONS)
  @IsUUID('all', { each: true })
  mentionIds?: string[];
}

export class ReactDto {
  @ApiProperty({ enum: REACTION_EMOJIS })
  @IsIn(REACTION_EMOJIS as unknown as string[], {
    message: 'That reaction is not available.',
  })
  emoji!: string;
}

export class TypingDto {
  @ApiProperty({ required: false, description: 'Writing in this thread' })
  @IsOptional()
  @IsUUID()
  parentId?: string;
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

  @ApiProperty({
    required: false,
    description: 'Replies of this top-level message, oldest first',
  })
  @IsOptional()
  @IsUUID()
  thread?: string;

  @ApiProperty({ required: false, default: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}
