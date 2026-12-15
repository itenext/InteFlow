import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { ConversationView, MessageView } from '@inteflow/shared';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import { AuditService } from '../common/audit/audit.service.js';
import { isUniqueViolation } from '../common/prisma-errors.js';
import type { AuthUser } from '../auth/auth-user.js';
import { userRefSelect } from '../projects/project.mapper.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import {
  attachmentInclude,
  linkUploadedFiles,
  liveAttachment,
  toAttachmentView,
} from './attachment.mapper.js';
import {
  ConversationAccessService,
  type ConversationWithContext,
} from './conversation-access.service.js';
import type { ListMessagesQuery, SendMessageDto } from './dto/message.dto.js';

const messageInclude = {
  sender: userRefSelect,
  attachments: { where: liveAttachment, include: attachmentInclude },
} as const;
type MessageRow = Prisma.MessageGetPayload<{ include: typeof messageInclude }>;

/**
 * Direct messages between two people, and one conversation per project.
 * Messages are saved first and then pushed to the people in the
 * conversation, decided here, never by the browser.
 */
@Injectable()
export class MessagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ConversationAccessService,
    private readonly realtime: RealtimeGateway,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  async listConversations(actor: AuthUser): Promise<ConversationView[]> {
    const rows = await this.prisma.conversation.findMany({
      where: {
        ...this.access.visibleWhere(actor),
        // Archived projects drop out of the list (still readable by link).
        NOT: { type: 'PROJECT', project: { archivedAt: { not: null } } },
      },
      include: {
        ...this.access.include,
        messages: {
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 1,
          include: { sender: { select: { name: true } } },
        },
      },
    });
    const unread = await this.unreadByConversation(
      actor,
      rows.map((r) => r.id),
    );
    return rows
      .map((row) => {
        const last = row.messages[0];
        return this.toConversationView(
          actor,
          row,
          unread.get(row.id) ?? 0,
          last
            ? {
                id: last.id,
                senderName: last.sender.name,
                preview: last.deletedAt
                  ? 'Message deleted'
                  : last.body.slice(0, 120) || 'Sent a file',
                createdAt: last.createdAt.toISOString(),
              }
            : null,
        );
      })
      .sort((a, b) => {
        if (a.lastMessageAt !== b.lastMessageAt) {
          if (!a.lastMessageAt) return 1;
          if (!b.lastMessageAt) return -1;
          return b.lastMessageAt.localeCompare(a.lastMessageAt);
        }
        return a.title.localeCompare(b.title);
      });
  }

  async getConversation(
    actor: AuthUser,
    id: string,
  ): Promise<ConversationView> {
    const row = await this.access.getVisible(actor, id);
    const unread = await this.unreadByConversation(actor, [id]);
    return this.toConversationView(actor, row, unread.get(id) ?? 0, null);
  }

  /** Finds or starts the direct conversation with another person. */
  async openDirect(actor: AuthUser, userId: string): Promise<ConversationView> {
    if (userId === actor.id) {
      throw new BadRequestException('You cannot message yourself.');
    }
    const other = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!other) throw new NotFoundException('User not found.');
    const directKey = [actor.id, userId].sort().join(':');
    let existing = await this.prisma.conversation.findUnique({
      where: { directKey },
    });
    if (!existing) {
      if (!other.isActive) {
        throw new BadRequestException('This account is deactivated.');
      }
      try {
        existing = await this.prisma.conversation.create({
          data: {
            type: 'DIRECT',
            directKey,
            members: {
              create: [{ userId: actor.id }, { userId }],
            },
          },
        });
      } catch (error) {
        // Both people opened it at the same moment: use the one that won.
        if (!isUniqueViolation(error)) throw error;
        existing = await this.prisma.conversation.findUniqueOrThrow({
          where: { directKey },
        });
      }
    }
    return this.getConversation(actor, existing.id);
  }

  async listMessages(
    actor: AuthUser,
    conversationId: string,
    query: ListMessagesQuery,
  ): Promise<MessageView[]> {
    const conversation = await this.access.getVisible(actor, conversationId);
    const editable = this.access.canSend(actor, conversation);
    const limit = query.limit ?? 50;

    let rows: MessageRow[];
    if (query.after) {
      rows = await this.prisma.message.findMany({
        where: { conversationId, createdAt: { gt: new Date(query.after) } },
        include: messageInclude,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: 200,
      });
    } else {
      if (query.before) {
        const cursor = await this.prisma.message.findFirst({
          where: { id: query.before, conversationId },
          select: { id: true },
        });
        if (!cursor) throw new NotFoundException('Message not found.');
      }
      rows = (
        await this.prisma.message.findMany({
          where: { conversationId },
          include: messageInclude,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: limit,
          ...(query.before ? { cursor: { id: query.before }, skip: 1 } : {}),
        })
      ).reverse();
    }
    return rows.map((r) => this.toMessageView(actor, r, editable));
  }

  async send(
    actor: AuthUser,
    conversationId: string,
    dto: SendMessageDto,
  ): Promise<MessageView> {
    const conversation = await this.access.getVisible(actor, conversationId);
    if (!this.access.canSend(actor, conversation)) {
      throw new BadRequestException(
        conversation.type === 'PROJECT'
          ? 'This project is archived. Its conversation is read-only.'
          : 'This account is deactivated. The conversation is read-only.',
      );
    }
    const body = dto.body ?? '';
    if (!body && !dto.attachmentIds?.length) {
      throw new BadRequestException('Write a message or attach a file.');
    }

    const now = new Date();
    const id = await this.prisma.$transaction(async (tx) => {
      const message = await tx.message.create({
        data: { conversationId, senderId: actor.id, body, createdAt: now },
      });
      await linkUploadedFiles(
        tx,
        actor,
        dto.attachmentIds,
        'MESSAGE',
        message.id,
      );
      await tx.conversation.update({
        where: { id: conversationId },
        data: { lastMessageAt: now },
      });
      await tx.conversationMember.upsert({
        where: { conversationId_userId: { conversationId, userId: actor.id } },
        create: { conversationId, userId: actor.id, lastReadAt: now },
        update: { lastReadAt: now },
      });
      return message.id;
    });

    const row = await this.prisma.message.findUniqueOrThrow({
      where: { id },
      include: messageInclude,
    });
    const people = await this.access.participants(conversation);
    for (const person of people) {
      // Each person gets their own view (what they may delete differs).
      this.realtime.emitToUsers(
        [person.id],
        'message:new',
        this.toMessageView(person, row, true),
      );
    }
    await this.notifications.markConversationRead(actor.id, conversationId);
    await this.notifications.notifyConversation({
      conversationId,
      userIds: people.map((p) => p.id),
      actorId: actor.id,
      title:
        conversation.type === 'PROJECT'
          ? `New messages in ${conversation.project?.name ?? 'a project'}, latest from ${actor.name}`
          : `${actor.name} sent you a message`,
    });
    return this.toMessageView(actor, row, true);
  }

  async markRead(actor: AuthUser, conversationId: string): Promise<void> {
    await this.access.getVisible(actor, conversationId);
    const now = new Date();
    await this.prisma.conversationMember.upsert({
      where: { conversationId_userId: { conversationId, userId: actor.id } },
      create: { conversationId, userId: actor.id, lastReadAt: now },
      update: { lastReadAt: now },
    });
    await this.notifications.markConversationRead(actor.id, conversationId);
    this.realtime.emitToUsers([actor.id], 'conversation:read', {
      conversationId,
    });
  }

  /** The sender, or the Admin, can delete a message. It shows as deleted. */
  async deleteMessage(actor: AuthUser, messageId: string): Promise<void> {
    const message = await this.prisma.message.findUnique({
      where: { id: messageId },
    });
    if (!message) throw new NotFoundException('Message not found.');
    const conversation = await this.access
      .getVisible(actor, message.conversationId)
      .catch(() => {
        throw new NotFoundException('Message not found.');
      });
    if (message.deletedAt) return;
    if (message.senderId !== actor.id && actor.role !== 'ADMIN') {
      throw new ForbiddenException('You can only delete your own messages.');
    }
    if (!this.access.canSend(actor, conversation)) {
      throw new BadRequestException('This conversation is read-only.');
    }
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.message.update({
        where: { id: messageId },
        data: { deletedAt: now, deletedById: actor.id },
      });
      await tx.attachment.updateMany({
        where: { messageId, deletedAt: null },
        data: { deletedAt: now, deletedById: actor.id },
      });
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'message.deleted',
          entityType: 'message',
          entityId: messageId,
          projectId: conversation.projectId,
          metadata: { conversationId: conversation.id },
        },
        tx,
      );
    });
    this.realtime.emitToUsers(
      (await this.access.participants(conversation)).map((p) => p.id),
      'message:deleted',
      { conversationId: conversation.id, messageId },
    );
  }

  /** Unread messages across every conversation the person can see. */
  async unreadTotal(actor: AuthUser): Promise<number> {
    const rows = await this.prisma.conversation.findMany({
      where: {
        ...this.access.visibleWhere(actor),
        NOT: { type: 'PROJECT', project: { archivedAt: { not: null } } },
      },
      select: { id: true },
    });
    const unread = await this.unreadByConversation(
      actor,
      rows.map((r) => r.id),
    );
    let total = 0;
    for (const count of unread.values()) total += count;
    return total;
  }

  // -------------------------------------------------------------------------

  private async unreadByConversation(
    actor: AuthUser,
    ids: string[],
  ): Promise<Map<string, number>> {
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.$queryRaw<
      { conversation_id: string; unread: bigint }[]
    >`
      SELECT m.conversation_id, count(*) AS unread
      FROM messages m
      LEFT JOIN conversation_members cm
        ON cm.conversation_id = m.conversation_id AND cm.user_id = ${actor.id}::uuid
      WHERE m.conversation_id IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})
        AND m.sender_id <> ${actor.id}::uuid
        AND m.deleted_at IS NULL
        AND (cm.last_read_at IS NULL OR m.created_at > cm.last_read_at)
      GROUP BY m.conversation_id`;
    return new Map(rows.map((r) => [r.conversation_id, Number(r.unread)]));
  }

  private toConversationView(
    actor: AuthUser,
    row: ConversationWithContext & { lastMessageAt: Date | null },
    unreadCount: number,
    lastMessage: ConversationView['lastMessage'],
  ): ConversationView {
    const other =
      row.type === 'DIRECT'
        ? (row.members.find((m) => m.userId !== actor.id)?.user ?? null)
        : null;
    return {
      id: row.id,
      type: row.type,
      title:
        row.type === 'PROJECT'
          ? (row.project?.name ?? 'Project')
          : (other?.name ?? 'Conversation'),
      otherUser: other
        ? {
            id: other.id,
            name: other.name,
            role: other.role,
            isActive: other.isActive,
          }
        : null,
      project: row.project
        ? {
            id: row.project.id,
            key: row.project.key,
            name: row.project.name,
            archived: row.project.archivedAt !== null,
          }
        : null,
      lastMessage,
      lastMessageAt: row.lastMessageAt?.toISOString() ?? null,
      unreadCount,
      canSend: this.access.canSend(actor, row),
    };
  }

  private toMessageView(
    viewer: Pick<AuthUser, 'id' | 'role'>,
    row: MessageRow,
    editable: boolean,
  ): MessageView {
    const deleted = row.deletedAt !== null;
    return {
      id: row.id,
      conversationId: row.conversationId,
      sender: row.sender,
      body: deleted ? '' : row.body,
      createdAt: row.createdAt.toISOString(),
      deleted,
      attachments: deleted
        ? []
        : row.attachments.map((a) => toAttachmentView(a, viewer, editable)),
      canDelete:
        !deleted &&
        editable &&
        (row.senderId === viewer.id || viewer.role === 'ADMIN'),
    };
  }
}
