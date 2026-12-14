import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsOptional,
  IsString,
  IsTimeZone,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

/** Fields a user may change on their own profile. Email and role are Admin-managed. */
export class UpdateProfileDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name?: string;

  @ApiProperty({ required: false, nullable: true, example: 'Asia/Kolkata' })
  @IsOptional()
  @ValidateIf((_o, value) => value !== null)
  @IsTimeZone()
  timezone?: string | null;
}
