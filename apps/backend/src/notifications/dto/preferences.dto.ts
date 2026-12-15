import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsIn } from 'class-validator';
import { NOTIFICATION_TYPES, type NotificationType } from '@inteflow/shared';

export class NotificationPreferencesDto {
  @ApiProperty({
    enum: NOTIFICATION_TYPES,
    isArray: true,
    description: 'The notification types to turn off; send [] for all on.',
  })
  @IsArray()
  @ArrayMaxSize(NOTIFICATION_TYPES.length)
  @IsIn(NOTIFICATION_TYPES, { each: true })
  muted!: NotificationType[];
}
