import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  NOTIFICATION_RETENTION_DAYS,
  NOTIFICATION_PREFERENCES,
  type ApiSuccess,
  type NotificationPreferences,
  type NotificationType,
  type NotificationView,
} from '@inteflow/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import { userRefSelect } from '../projects/project.mapper.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import type { ListNotificationsQuery } from './dto/list-notifications.query.js';

export interface NotifyInput {
  /** Who should hear about it. The actor and inactive accounts are skipped. */
  userIds: Iterable<string>;
  type: NotificationType;
  entityType: NotificationView['entityType'];
  entityId?: string | null;
  title: string;
  actorId?: string | null;
}

const include = { actor: userRefSelect } as const;
type Row = Prisma.NotificationGetPayload<{ include: typeof include }>;

function toView(row: Row): NotificationView {
  return {
    id: row.id,
    type: row.type,
    entityType: row.entityType as NotificationView['entityType'],
    entityId: row.entityId,
    title: row.title,
    actor: row.actor,
    readAt: row.readAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * In-app notifications. Services call notify() after their change has been
 * committed: the rows are saved first, then pushed to open browser tabs.
 * A failure here never undoes the change that caused it.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async notify(input: NotifyInput): Promise<void> {
    try {
      const wanted = [...new Set(input.userIds)].filter(
        (id) => id !== input.actorId,
      );
      if (wanted.length === 0) return;
      const active = await this.recipients(wanted, input.type);
      if (active.length === 0) return;
      const rows = await this.prisma.notification.createManyAndReturn({
        data: active.map((user) => ({
          userId: user.id,
          type: input.type,
          entityType: input.entityType,
          entityId: input.entityId ?? null,
          title: input.title.slice(0, 300),
          actorId: input.actorId ?? null,
        })),
        include,
      });
      for (const row of rows) {
        this.realtime.emitToUsers(
          [row.userId],
          'notification:new',
          toView(row),
        );
      }
    } catch (error) {
      this.logger.error(`Could not save notifications: ${String(error)}`);
    }
  }

  /** Active accounts that have not turned this type off. */
  private recipients(userIds: string[], type: NotificationType) {
    return this.prisma.user.findMany({
      where: {
        id: { in: userIds },
        isActive: true,
        NOT: { mutedNotifications: { has: type } },
      },
      select: { id: true },
    });
  }

  /**
   * New messages: one unread notification per person and conversation.
   * While it is unread, later messages refresh it instead of adding more.
   */
  async notifyConversation(input: {
    conversationId: string;
    userIds: Iterable<string>;
    title: string;
    actorId: string;
  }): Promise<void> {
    try {
      const wanted = [...new Set(input.userIds)].filter(
        (id) => id !== input.actorId,
      );
      if (wanted.length === 0) return;
      const people = await this.recipients(wanted, 'MESSAGE_RECEIVED');
      const now = new Date();
      for (const { id: userId } of people) {
        const existing = await this.prisma.notification.findFirst({
          where: {
            userId,
            type: 'MESSAGE_RECEIVED',
            entityId: input.conversationId,
            readAt: null,
          },
          select: { id: true },
        });
        const data = {
          title: input.title.slice(0, 300),
          actorId: input.actorId,
          createdAt: now,
        };
        const row = existing
          ? await this.prisma.notification.update({
              where: { id: existing.id },
              data,
              include,
            })
          : await this.prisma.notification.create({
              data: {
                ...data,
                userId,
                type: 'MESSAGE_RECEIVED',
                entityType: 'CONVERSATION',
                entityId: input.conversationId,
              },
              include,
            });
        this.realtime.emitToUsers([userId], 'notification:new', toView(row));
      }
    } catch (error) {
      this.logger.error(`Could not save notifications: ${String(error)}`);
    }
  }

  /** Reading a conversation also clears its message notification. */
  async markConversationRead(
    userId: string,
    conversationId: string,
  ): Promise<void> {
    await this.prisma.notification.updateMany({
      where: {
        userId,
        type: 'MESSAGE_RECEIVED',
        entityId: conversationId,
        readAt: null,
      },
      data: { readAt: new Date() },
    });
  }

  async preferences(userId: string): Promise<NotificationPreferences> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { mutedNotifications: true },
    });
    return { muted: user.mutedNotifications };
  }

  async setPreferences(
    actor: AuthUser,
    muted: NotificationType[],
  ): Promise<NotificationPreferences> {
    const allowed = new Set<NotificationType>(
      NOTIFICATION_PREFERENCES.filter(
        (p) => !p.adminOnly || actor.role === 'ADMIN',
      ).map((p) => p.type),
    );
    const clean = [...new Set(muted)].filter((t) => allowed.has(t));
    const saved = await this.prisma.user.update({
      where: { id: actor.id },
      data: { mutedNotifications: clean },
      select: { mutedNotifications: true },
    });
    return { muted: saved.mutedNotifications };
  }

  async list(
    actor: AuthUser,
    query: ListNotificationsQuery,
  ): Promise<ApiSuccess<NotificationView[]>> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const where: Prisma.NotificationWhereInput = {
      userId: actor.id,
      ...(query.unread ? { readAt: null } : {}),
      ...(query.since ? { createdAt: { gt: new Date(query.since) } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        include,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.notification.count({ where }),
    ]);
    return {
      success: true,
      data: rows.map(toView),
      meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    };
  }

  unreadCount(userId: string): Promise<number> {
    return this.prisma.notification.count({ where: { userId, readAt: null } });
  }

  async markRead(actor: AuthUser, id: string): Promise<NotificationView> {
    const row = await this.prisma.notification.findFirst({
      where: { id, userId: actor.id },
    });
    if (!row) throw new NotFoundException('Notification not found.');
    const saved = await this.prisma.notification.update({
      where: { id },
      data: { readAt: row.readAt ?? new Date() },
      include,
    });
    return toView(saved);
  }

  async markAllRead(actor: AuthUser): Promise<{ updated: number }> {
    const result = await this.prisma.notification.updateMany({
      where: { userId: actor.id, readAt: null },
      data: { readAt: new Date() },
    });
    return { updated: result.count };
  }

  /** Retention: notifications are kept for 180 days. */
  async purgeOld(now = new Date()): Promise<number> {
    const cutoff = new Date(
      now.getTime() - NOTIFICATION_RETENTION_DAYS * 24 * 60 * 60 * 1000,
    );
    const result = await this.prisma.notification.deleteMany({
      where: { createdAt: { lt: cutoff } },
    });
    return result.count;
  }
}
