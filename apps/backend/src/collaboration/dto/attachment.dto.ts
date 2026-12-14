import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ATTACHMENT_OWNER_TYPES,
  MAX_FILE_SIZE_BYTES,
  type AttachmentOwnerType,
} from '@inteflow/shared';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class CreateUploadDto {
  @ApiProperty({ enum: ATTACHMENT_OWNER_TYPES })
  @IsIn(ATTACHMENT_OWNER_TYPES)
  ownerType!: AttachmentOwnerType;

  @ApiProperty({
    required: false,
    description:
      'The task, project or announcement. Leave out for MESSAGE and TASK_UPDATE: those files are attached when the message or update is sent.',
  })
  @IsOptional()
  @IsUUID()
  ownerId?: string;

  @ApiProperty({ example: 'design.pdf' })
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  fileName!: string;

  @ApiProperty({ description: 'Exact size in bytes (max 25 MB)' })
  @Type(() => Number)
  @IsInt()
  @Min(1, { message: 'The file is empty.' })
  @Max(MAX_FILE_SIZE_BYTES, { message: 'Files can be at most 25 MB.' })
  sizeBytes!: number;
}

export class ListAttachmentsQuery {
  @ApiProperty({ enum: ['TASK', 'PROJECT', 'ANNOUNCEMENT'] })
  @IsIn(['TASK', 'PROJECT', 'ANNOUNCEMENT'])
  ownerType!: 'TASK' | 'PROJECT' | 'ANNOUNCEMENT';

  @ApiProperty()
  @IsUUID()
  ownerId!: string;
}
