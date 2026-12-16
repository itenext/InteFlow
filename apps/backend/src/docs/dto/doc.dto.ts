import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { DOC_BODY_MAX, DOC_TITLE_MAX, MAX_MENTIONS } from '@inteflow/shared';
import { trim } from '../../projects/dto/transforms.js';

const TITLE = { message: 'Give the page a title.' };
const BODY = {
  message: `A page can hold at most ${DOC_BODY_MAX.toLocaleString('en-IN')} characters.`,
};

export class CreateDocDto {
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(1, TITLE)
  @MaxLength(DOC_TITLE_MAX)
  title!: string;

  @ApiProperty({ required: false, description: 'Markdown' })
  @IsOptional()
  @IsString()
  @MaxLength(DOC_BODY_MAX, BODY)
  body?: string;

  @ApiProperty({ required: false, description: 'Put it under this page' })
  @IsOptional()
  @IsUUID()
  parentId?: string;

  @ApiProperty({ required: false, type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_MENTIONS)
  @IsUUID('all', { each: true })
  mentionIds?: string[];
}

export class UpdateDocDto {
  @ApiProperty({ description: 'The version you started editing from' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version!: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1, TITLE)
  @MaxLength(DOC_TITLE_MAX)
  title?: string;

  @ApiProperty({ required: false, description: 'Markdown' })
  @IsOptional()
  @IsString()
  @MaxLength(DOC_BODY_MAX, BODY)
  body?: string;

  @ApiProperty({ required: false, type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_MENTIONS)
  @IsUUID('all', { each: true })
  mentionIds?: string[];
}

export class RestoreDocDto {
  @ApiProperty({ description: 'The version to bring back' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version!: number;
}
