import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsUUID,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { MAX_MENTIONS } from '@inteflow/shared';
import { trim, trimOrNull } from '../../projects/dto/transforms.js';

export class SubmitTaskDto {
  @ApiProperty({ description: 'What was done, for the reviewer' })
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(4000)
  summary!: string;
}

export class ReviewTaskDto {
  @ApiProperty({ enum: ['APPROVE', 'REQUEST_CHANGES'] })
  @IsIn(['APPROVE', 'REQUEST_CHANGES'])
  decision!: 'APPROVE' | 'REQUEST_CHANGES';

  @ApiProperty({
    required: false,
    description: 'Required when requesting changes',
  })
  @Transform(trimOrNull)
  @ValidateIf(
    (dto: ReviewTaskDto, value) =>
      dto.decision === 'REQUEST_CHANGES' ||
      (value !== null && value !== undefined),
  )
  @IsString({ message: 'Feedback is required when requesting changes' })
  @MinLength(3, { message: 'Feedback is required when requesting changes' })
  @MaxLength(4000)
  feedback?: string | null;
}

export class ReasonDto {
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(3, { message: 'Give a reason (at least 3 characters)' })
  @MaxLength(2000)
  reason!: string;
}

export class OptionalReasonDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(2000)
  reason?: string | null;
}

export class CreateTaskUpdateDto {
  @ApiProperty({ example: 'Finished the header and footer.' })
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(4000)
  summary!: string;

  @ApiProperty({ minimum: 0, maximum: 100 })
  @IsInt()
  @Min(0)
  @Max(100)
  progressPct!: number;

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(2000)
  blocker?: string | null;

  @ApiProperty({
    required: false,
    type: [String],
    description: 'Files uploaded with ownerType TASK_UPDATE',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsUUID('all', { each: true })
  attachmentIds?: string[];
}

export class CommentDto {
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(5000)
  body!: string;

  @ApiProperty({
    required: false,
    type: [String],
    description:
      'People @mentioned in the body. Anyone who cannot see the task is dropped.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_MENTIONS)
  @IsUUID('all', { each: true })
  mentionIds?: string[];
}
