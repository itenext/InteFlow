import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  CHECKLIST_ITEM_MAX,
  LABEL_COLORS,
  LABEL_NAME_MAX,
  LABELS_PER_TASK_MAX,
  type LabelColor,
} from '@inteflow/shared';
import { trim } from '../../projects/dto/transforms.js';

export class ChecklistItemDto {
  @ApiProperty({ example: 'Write the release notes' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(CHECKLIST_ITEM_MAX)
  text!: string;
}

export class UpdateChecklistItemDto {
  @ApiProperty({ required: false })
  @ValidateIf((_, value) => value !== undefined)
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(CHECKLIST_ITEM_MAX)
  text?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsBoolean()
  done?: boolean;
}

export class AddDependencyDto {
  @ApiProperty({ description: 'The task this one waits on (same project)' })
  @IsUUID()
  taskId!: string;
}

export class SetLabelsDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMaxSize(LABELS_PER_TASK_MAX)
  @IsUUID('all', { each: true })
  labelIds!: string[];
}

export class LabelDto {
  @ApiProperty({ example: 'Bug' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(LABEL_NAME_MAX)
  name!: string;

  @ApiProperty({ enum: LABEL_COLORS })
  @IsIn(LABEL_COLORS)
  color!: LabelColor;
}
