import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { PASSWORD_MAX_LENGTH } from '@inteflow/shared';

export class LoginDto {
  @ApiProperty({ example: 'admin@intenext.com' })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail({}, { message: 'Enter a valid email address' })
  @MaxLength(254)
  email!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(PASSWORD_MAX_LENGTH)
  password!: string;

  @ApiProperty({
    required: false,
    description: 'Keep me signed in for 30 days',
  })
  @IsOptional()
  @IsBoolean()
  rememberMe?: boolean;
}
