import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  SEARCH_KINDS,
  SEARCH_MAX_LENGTH,
  SEARCH_MIN_LENGTH,
  type SearchKind,
} from '@inteflow/shared';
import { trim } from '../../projects/dto/transforms.js';

export class SearchQuery {
  @ApiProperty({
    description: 'Words to find (all of them, in any order)',
    minLength: SEARCH_MIN_LENGTH,
    maxLength: SEARCH_MAX_LENGTH,
  })
  @Transform(trim)
  @IsString()
  @MinLength(SEARCH_MIN_LENGTH, {
    message: `Type at least ${SEARCH_MIN_LENGTH} characters to search.`,
  })
  @MaxLength(SEARCH_MAX_LENGTH)
  q!: string;

  @ApiProperty({
    required: false,
    enum: SEARCH_KINDS,
    description: 'Only this kind, with more results',
  })
  @IsOptional()
  @IsIn(SEARCH_KINDS)
  kind?: SearchKind;
}
