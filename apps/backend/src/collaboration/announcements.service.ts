import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AnnouncementView } from '@inteflow/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import { AuditService } from '../common/audit/audit.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import { userRefSelect } from '../projects/project.mapper.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import {
  attachmentInclude,
  liveAttachment,
  toAttachmentView,
} from './attachment.mapper.js';
import type {
  CreateAnnouncementDto,
  ListAnnouncementsQuery,
  UpdateAnnouncementDto,
} from './dto/announcement.dto.js';

const NOT_FOUND = 'Announcement not found.';

const include = {
  createdBy: userRefSelect,
  attachments: {
    where: liveAttachment,
    include: attachmentInclude,
    orderBy: { createdAt: 'asc' },
  },
  _count: { select: { recipients: true } },
} as const;
type Row = Prisma.AnnouncementGetPayload<{ include: typeof include }>;

/**
 * Admin announcements to the whole team. Drafts are visible only to the
 * Admin. Publishing sends a notification to every active Team Member and
 * records who has read it. Expired or archived announcements stop showing.
 */
@Injectable()
export class AnnouncementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeGateway,
  ) {}

  /** What a Team Member can see right now. */
  private memberWhere(now = new Date()): Prisma.AnnouncementWhereInput {
    return {
      status: 'PUBLISHED',
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    };
  }

  async list(
    actor: AuthUser,
    query: ListAnnouncementsQuery,
  ): Promise<AnnouncementView[]> {
    const admin = actor.role === 'ADMIN';
    const rows = await this.prisma.announcement.findMany({
      where: admin
        ? query.status
          ? { status: query.status }
          : {}
        : this.memberWhere(),
      include,
      orderBy: admin
        ? [{ updatedAt: 'desc' }]
        : [{ publishedAt: 'desc' }, { id: 'desc' }],
    });
    return this.toViews(actor, rows);
  }

  async get(actor: AuthUser, id: string): Promise<AnnouncementView> {
    const row = await this.prisma.announcement.findFirst({
      where: {
        id,
        ...(actor.role === 'ADMIN' ? {} : this.memberWhere()),
      },
      include,
    });
    if (!row) throw new NotFoundException(NOT_FOUND);
    return (await this.toViews(actor, [row]))[0]!;
  }

  async create(
    actor: AuthUser,
    dto: CreateAnnouncementDto,
  ): Promise<AnnouncementView> {
    const expiresAt = this.futureOrNull(dto.expiresAt);
    const row = await this.prisma.$transaction(async (tx) => {
      const created = await tx.announcement.create({
        data: {
          title: dto.title,
          body: dto.body,
          expiresAt,
          createdById: actor.id,
        },
      });
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'announcement.created',
          entityType: 'announcement',
          entityId: created.id,
          after: { title: created.title },
        },
        tx,
      );
      return created;
    });
    return this.get(actor, row.id);
  }

  /** Drafts and published announcements can be corrected; archived cannot. */
  async update(
    actor: AuthUser,
    id: string,
    dto: UpdateAnnouncementDto,
  ): Promise<AnnouncementView> {
    const current = await this.getRow(id);
    if (current.status === 'ARCHIVED') {
      throw new BadRequestException(
        'Archived announcements cannot be changed.',
      );
    }
    const data: Prisma.AnnouncementUpdateInput = {};
    if (dto.title !== undefined) data.title = dto.title;
    if (dto.body !== undefined) data.body = dto.body;
    if (dto.expiresAt !== undefined) {
      data.expiresAt = this.futureOrNull(dto.expiresAt);
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.announcement.update({ where: { id }, data });
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'announcement.updated',
          entityType: 'announcement',
          entityId: id,
          before: { title: current.title },
          after: { title: dto.title ?? current.title },
        },
        tx,
      );
    });
    return this.get(actor, id);
  }

  async publish(actor: AuthUser, id: string): Promise<AnnouncementView> {
    const current = await this.getRow(id);
    if (current.status !== 'DRAFT') {
      throw new BadRequestException('Only drafts can be published.');
    }
    if (current.expiresAt && current.expiresAt <= new Date()) {
      throw new BadRequestException(
        'The expiry time has passed. Change it before publishing.',
      );
    }
    const members = await this.prisma.user.findMany({
      where: { role: 'MEMBER', isActive: true },
      select: { id: true },
    });
    await this.prisma.$transaction(async (tx) => {
      // Guard against two publishes at once.
      const result = await tx.announcement.updateMany({
        where: { id, status: 'DRAFT' },
        data: { status: 'PUBLISHED', publishedAt: new Date() },
      });
      if (result.count !== 1) {
        throw new BadRequestException('Only drafts can be published.');
      }
      await tx.announcementRecipient.createMany({
        data: members.map((m) => ({ announcementId: id, userId: m.id })),
        skipDuplicates: true,
      });
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'announcement.published',
          entityType: 'announcement',
          entityId: id,
          metadata: { title: current.title, recipients: members.length },
        },
        tx,
      );
    });
    const ids = members.map((m) => m.id);
    await this.notifications.notify({
      userIds: ids,
      type: 'ANNOUNCEMENT_PUBLISHED',
      entityType: 'ANNOUNCEMENT',
      entityId: id,
      title: `New announcement: ${current.title}`,
      actorId: actor.id,
    });
    this.realtime.emitToUsers(ids, 'announcement:published', { id });
    return this.get(actor, id);
  }

  async archive(actor: AuthUser, id: string): Promise<AnnouncementView> {
    const current = await this.getRow(id);
    if (current.status !== 'PUBLISHED') {
      throw new BadRequestException(
        'Only published announcements can be archived. Delete a draft instead.',
      );
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.announcement.update({
        where: { id },
        data: { status: 'ARCHIVED' },
      });
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'announcement.archived',
          entityType: 'announcement',
          entityId: id,
          metadata: { title: current.title },
        },
        tx,
      );
    });
    return this.get(actor, id);
  }

  /** Drafts only: nobody else has seen them. Their files are released. */
  async removeDraft(actor: AuthUser, id: string): Promise<void> {
    const current = await this.getRow(id);
    if (current.status !== 'DRAFT') {
      throw new BadRequestException(
        'Published announcements are kept. Archive it instead.',
      );
    }
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.attachment.updateMany({
        where: { announcementId: id },
        data: {
          announcementId: null,
          deletedAt: now,
          deletedById: actor.id,
        },
      });
      await tx.announcement.delete({ where: { id } });
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'announcement.deleted',
          entityType: 'announcement',
          entityId: id,
          before: { title: current.title },
        },
        tx,
      );
    });
  }

  /** A Team Member marks an announcement as read. */
  async markRead(actor: AuthUser, id: string): Promise<AnnouncementView> {
    const view = await this.get(actor, id);
    if (actor.role !== 'ADMIN') {
      // Keeps the first read time if there already was one.
      const now = new Date();
      await this.prisma.announcementRecipient.createMany({
        data: [{ announcementId: id, userId: actor.id, readAt: now }],
        skipDuplicates: true,
      });
      await this.prisma.announcementRecipient.updateMany({
        where: { announcementId: id, userId: actor.id, readAt: null },
        data: { readAt: now },
      });
      // Its notification is read too.
      await this.prisma.notification.updateMany({
        where: {
          userId: actor.id,
          entityType: 'ANNOUNCEMENT',
          entityId: id,
          readAt: null,
        },
        data: { readAt: now },
      });
      return { ...view, read: true };
    }
    return view;
  }

  async unreadCount(actor: AuthUser): Promise<number> {
    if (actor.role === 'ADMIN') return 0;
    return this.prisma.announcement.count({
      where: {
        ...this.memberWhere(),
        NOT: {
          recipients: { some: { userId: actor.id, readAt: { not: null } } },
        },
      },
    });
  }

  // -------------------------------------------------------------------------

  private async getRow(id: string) {
    const row = await this.prisma.announcement.findUnique({ where: { id } });
    if (!row) throw new NotFoundException(NOT_FOUND);
    return row;
  }

  private futureOrNull(value: string | null | undefined): Date | null {
    if (!value) return null;
    const date = new Date(value);
    if (date <= new Date()) {
      throw new BadRequestException('The expiry time must be in the future.');
    }
    return date;
  }

  private async toViews(
    actor: AuthUser,
    rows: Row[],
  ): Promise<AnnouncementView[]> {
    const ids = rows.map((r) => r.id);
    const admin = actor.role === 'ADMIN';
    const [mine, readCounts] = await Promise.all([
      admin
        ? Promise.resolve([])
        : this.prisma.announcementRecipient.findMany({
            where: {
              announcementId: { in: ids },
              userId: actor.id,
              readAt: { not: null },
            },
            select: { announcementId: true },
          }),
      admin
        ? this.prisma.announcementRecipient.groupBy({
            by: ['announcementId'],
            where: { announcementId: { in: ids }, readAt: { not: null } },
            _count: true,
          })
        : Promise.resolve([]),
    ]);
    const readByMe = new Set(mine.map((r) => r.announcementId));
    const readCount = new Map(
      readCounts.map((r) => [r.announcementId, r._count]),
    );
    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      body: row.body,
      status: row.status,
      publishedAt: row.publishedAt?.toISOString() ?? null,
      expiresAt: row.expiresAt?.toISOString() ?? null,
      createdBy: row.createdBy,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      read: admin ? true : readByMe.has(row.id),
      readCount: admin ? (readCount.get(row.id) ?? 0) : null,
      recipientCount: admin ? row._count.recipients : null,
      attachments: row.attachments.map((a) =>
        toAttachmentView(a, actor, admin && row.status !== 'ARCHIVED'),
      ),
    }));
  }
}
