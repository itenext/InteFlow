import { Global, Module } from '@nestjs/common';
import { NotificationsController } from './notifications.controller.js';
import { MentionsService } from './mentions.service.js';
import { NotificationsService } from './notifications.service.js';

@Global()
@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService, MentionsService],
  exports: [NotificationsService, MentionsService],
})
export class NotificationsModule {}
