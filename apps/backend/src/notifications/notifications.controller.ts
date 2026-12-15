import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Body,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type {
  ApiSuccess,
  NotificationPreferences,
  NotificationView,
} from '@inteflow/shared';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { ListNotificationsQuery } from './dto/list-notifications.query.js';
import { NotificationPreferencesDto } from './dto/preferences.dto.js';
import { NotificationsService } from './notifications.service.js';

@ApiTags('Notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'Your notifications, newest first' })
  list(
    @CurrentUser() actor: AuthUser,
    @Query() query: ListNotificationsQuery,
  ): Promise<ApiSuccess<NotificationView[]>> {
    return this.notifications.list(actor, query);
  }

  @Get('preferences')
  @ApiOperation({ summary: 'The notification types you have turned off' })
  preferences(
    @CurrentUser() actor: AuthUser,
  ): Promise<NotificationPreferences> {
    return this.notifications.preferences(actor.id);
  }

  @Put('preferences')
  @ApiOperation({
    summary: 'Choose which notification types to turn off',
    description:
      'Storage alerts cannot be turned off. Review notifications can only be turned off by the Admin.',
  })
  setPreferences(
    @CurrentUser() actor: AuthUser,
    @Body() dto: NotificationPreferencesDto,
  ): Promise<NotificationPreferences> {
    return this.notifications.setPreferences(actor, dto.muted);
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark one notification as read' })
  markRead(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<NotificationView> {
    return this.notifications.markRead(actor, id);
  }

  @Post('read-all')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark all your notifications as read' })
  markAllRead(@CurrentUser() actor: AuthUser): Promise<{ updated: number }> {
    return this.notifications.markAllRead(actor);
  }
}
