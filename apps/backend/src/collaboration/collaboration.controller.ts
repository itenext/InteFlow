import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type {
  AnnouncementView,
  AttachmentView,
  ConversationView,
  DownloadTicket,
  MentionCandidate,
  MessageView,
  ReactionView,
  StorageUsage,
  UnreadCounts,
  UploadTicket,
} from '@inteflow/shared';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { AnnouncementsService } from './announcements.service.js';
import { AttachmentsService } from './attachments.service.js';
import {
  CreateAnnouncementDto,
  ListAnnouncementsQuery,
  UpdateAnnouncementDto,
} from './dto/announcement.dto.js';
import { CreateUploadDto, ListAttachmentsQuery } from './dto/attachment.dto.js';
import {
  ListMessagesQuery,
  OpenDirectDto,
  ReactDto,
  SendMessageDto,
  TypingDto,
} from './dto/message.dto.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import { MessagesService } from './messages.service.js';

@ApiTags('Messages')
@ApiBearerAuth()
@Controller()
export class MessagesController {
  constructor(
    private readonly messages: MessagesService,
    private readonly realtime: RealtimeGateway,
  ) {}

  @Get('presence')
  @ApiOperation({ summary: 'Who is online now (has the app open)' })
  presence(): { online: string[] } {
    return { online: this.realtime.onlineUserIds() };
  }

  @Get('conversations')
  @ApiOperation({ summary: 'Your direct and project conversations' })
  list(@CurrentUser() actor: AuthUser): Promise<ConversationView[]> {
    return this.messages.listConversations(actor);
  }

  @Post('conversations/direct')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Open (or start) a direct conversation' })
  openDirect(
    @CurrentUser() actor: AuthUser,
    @Body() dto: OpenDirectDto,
  ): Promise<ConversationView> {
    return this.messages.openDirect(actor, dto.userId);
  }

  @Get('conversations/:id')
  get(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ConversationView> {
    return this.messages.getConversation(actor, id);
  }

  @Get('conversations/:id/messages')
  @ApiOperation({
    summary: 'Messages, oldest first (pages with before / after)',
  })
  listMessages(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ListMessagesQuery,
  ): Promise<MessageView[]> {
    return this.messages.listMessages(actor, id, query);
  }

  @Post('conversations/:id/messages')
  send(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SendMessageDto,
  ): Promise<MessageView> {
    return this.messages.send(actor, id, dto);
  }

  @Get('conversations/:id/members')
  @ApiOperation({ summary: 'Who can be @mentioned in this conversation' })
  members(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<MentionCandidate[]> {
    return this.messages.mentionCandidates(actor, id);
  }

  @Post('conversations/:id/typing')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Tell the others you are writing' })
  typing(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TypingDto,
  ): Promise<void> {
    return this.messages.typing(actor, id, dto.parentId);
  }

  @Post('messages/:id/reactions')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Add a reaction, or take yours away' })
  react(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReactDto,
  ): Promise<ReactionView[]> {
    return this.messages.toggleReaction(actor, id, dto.emoji);
  }

  @Post('conversations/:id/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  markRead(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.messages.markRead(actor, id);
  }

  @Delete('messages/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a message (sender or Admin)' })
  deleteMessage(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.messages.deleteMessage(actor, id);
  }
}

@ApiTags('Announcements')
@ApiBearerAuth()
@Controller('announcements')
export class AnnouncementsController {
  constructor(private readonly announcements: AnnouncementsService) {}

  @Get()
  @ApiOperation({
    summary:
      'Admin: all (filter by status). Team Member: current published ones',
  })
  list(
    @CurrentUser() actor: AuthUser,
    @Query() query: ListAnnouncementsQuery,
  ): Promise<AnnouncementView[]> {
    return this.announcements.list(actor, query);
  }

  @Get(':id')
  get(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AnnouncementView> {
    return this.announcements.get(actor, id);
  }

  @Roles('ADMIN')
  @Post()
  @ApiOperation({ summary: 'Create a draft (Admin)' })
  create(
    @CurrentUser() actor: AuthUser,
    @Body() dto: CreateAnnouncementDto,
  ): Promise<AnnouncementView> {
    return this.announcements.create(actor, dto);
  }

  @Roles('ADMIN')
  @Patch(':id')
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAnnouncementDto,
  ): Promise<AnnouncementView> {
    return this.announcements.update(actor, id, dto);
  }

  @Roles('ADMIN')
  @Post(':id/publish')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Publish and notify every Team Member (Admin)' })
  publish(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AnnouncementView> {
    return this.announcements.publish(actor, id);
  }

  @Roles('ADMIN')
  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  archive(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AnnouncementView> {
    return this.announcements.archive(actor, id);
  }

  @Roles('ADMIN')
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a draft (Admin)' })
  remove(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.announcements.removeDraft(actor, id);
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.OK)
  markRead(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AnnouncementView> {
    return this.announcements.markRead(actor, id);
  }
}

@ApiTags('Files')
@ApiBearerAuth()
@Controller('attachments')
export class AttachmentsController {
  constructor(private readonly attachments: AttachmentsService) {}

  @Post('upload-url')
  @ApiOperation({
    summary: 'Get a 5-minute upload link (checks type, size and access)',
  })
  createUpload(
    @CurrentUser() actor: AuthUser,
    @Body() dto: CreateUploadDto,
  ): Promise<UploadTicket> {
    return this.attachments.createUpload(actor, dto);
  }

  @Post(':id/complete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Confirm an upload arrived' })
  complete(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AttachmentView> {
    return this.attachments.complete(actor, id);
  }

  @Get()
  @ApiOperation({ summary: 'Files of a task, project or announcement' })
  list(
    @CurrentUser() actor: AuthUser,
    @Query() query: ListAttachmentsQuery,
  ): Promise<AttachmentView[]> {
    return this.attachments.list(actor, query);
  }

  @Roles('ADMIN')
  @Get('usage')
  @ApiOperation({ summary: 'Storage used by files (Admin)' })
  usage(): Promise<StorageUsage> {
    return this.attachments.usage();
  }

  @Get(':id/download')
  @ApiOperation({ summary: 'Get a 5-minute download link' })
  download(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<DownloadTicket> {
    return this.attachments.download(actor, id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a file (uploader or Admin)' })
  remove(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.attachments.remove(actor, id);
  }
}

@ApiTags('Notifications')
@ApiBearerAuth()
@Controller('unread-counts')
export class UnreadCountsController {
  constructor(
    private readonly notifications: NotificationsService,
    private readonly messages: MessagesService,
    private readonly announcements: AnnouncementsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Unread notifications, messages and announcements' })
  async get(@CurrentUser() actor: AuthUser): Promise<UnreadCounts> {
    const [notifications, messages, announcements] = await Promise.all([
      this.notifications.unreadCount(actor.id),
      this.messages.unreadTotal(actor),
      this.announcements.unreadCount(actor),
    ]);
    return { notifications, messages, announcements };
  }
}
