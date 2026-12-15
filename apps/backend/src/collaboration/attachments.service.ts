import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  STORAGE_ALERT_BYTES,
  allowedMimeType,
  type AttachmentView,
  type DownloadTicket,
  type StorageUsage,
  type UploadTicket,
} from '@inteflow/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import { AuditService } from '../common/audit/audit.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import { ProjectAccessService } from '../projects/project-access.service.js';
import { TaskAccessService } from '../tasks/task-access.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import {
  LINK_TTL_SECONDS,
  StorageService,
} from '../storage/storage.service.js';
import {
  OWNER_COLUMN,
  attachmentInclude,
  cleanFileName,
  liveAttachment,
  ownerIdOf,
  toAttachmentView,
  type AttachmentRow,
} from './attachment.mapper.js';
import { ConversationAccessService } from './conversation-access.service.js';
import type {
  CreateUploadDto,
  ListAttachmentsQuery,
} from './dto/attachment.dto.js';

const NOT_FOUND = 'File not found.';

/**
 * Files. Upload: the browser asks for a 5-minute upload link, sends the file
 * straight to storage, then confirms. Download: access is checked against
 * the file's owner (task, project, message, announcement) every time, and a
 * 5-minute link is returned. There is never a permanent public URL.
 */
@Injectable()
export class AttachmentsService {
  private readonly logger = new Logger(AttachmentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly projects: ProjectAccessService,
    private readonly tasks: TaskAccessService,
    private readonly conversations: ConversationAccessService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  async createUpload(
    actor: AuthUser,
    dto: CreateUploadDto,
  ): Promise<UploadTicket> {
    const name = cleanFileName(dto.fileName);
    const mimeType = allowedMimeType(name);
    if (!name || !mimeType) {
      throw new BadRequestException(
        'This file type is not allowed. Use PDF, images (PNG, JPG, WebP), Word, Excel, PowerPoint, TXT, CSV or ZIP.',
      );
    }

    const ownerType = dto.ownerType;
    const linksLater = ownerType === 'MESSAGE' || ownerType === 'TASK_UPDATE';
    if (linksLater && dto.ownerId) {
      throw new BadRequestException(
        'Files for messages and progress updates are attached when you send them.',
      );
    }
    if (ownerType !== 'MESSAGE' && ownerType !== 'TASK_UPDATE') {
      if (!dto.ownerId) throw new BadRequestException('ownerId is required.');
      await this.requireAttachable(actor, ownerType, dto.ownerId);
    }

    const storageKey = this.storage.newKey();
    const row = await this.prisma.attachment.create({
      data: {
        ownerType: dto.ownerType,
        ...(linksLater ? {} : { [OWNER_COLUMN[dto.ownerType]]: dto.ownerId }),
        storageKey,
        originalName: name,
        mimeType,
        sizeBytes: dto.sizeBytes,
        uploadedById: actor.id,
      },
      include: attachmentInclude,
    });
    const upload = await this.storage.driver.presignUpload(
      storageKey,
      { contentType: mimeType, sizeBytes: dto.sizeBytes },
      LINK_TTL_SECONDS,
    );
    return {
      attachment: toAttachmentView(row, actor, true),
      upload: { method: 'PUT', ...upload },
      expiresAt: new Date(Date.now() + LINK_TTL_SECONDS * 1000).toISOString(),
    };
  }

  /** Confirms the file arrived in storage with the declared size. */
  async complete(actor: AuthUser, id: string): Promise<AttachmentView> {
    const row = await this.prisma.attachment.findFirst({
      where: { id, uploadedById: actor.id, deletedAt: null },
      include: attachmentInclude,
    });
    if (!row) throw new NotFoundException(NOT_FOUND);
    if (row.uploadedAt) return toAttachmentView(row, actor, true);

    const size = await this.storage.driver.size(row.storageKey);
    if (size === null) {
      throw new BadRequestException(
        'The upload has not arrived yet. Try again.',
      );
    }
    if (size !== row.sizeBytes) {
      await this.storage.driver.remove(row.storageKey);
      throw new BadRequestException(
        'The uploaded file does not match. Upload it again.',
      );
    }
    const before = await this.totalBytes();
    const saved = await this.prisma.attachment.update({
      where: { id },
      data: { uploadedAt: new Date() },
      include: attachmentInclude,
    });
    if (before <= STORAGE_ALERT_BYTES && before + size > STORAGE_ALERT_BYTES) {
      await this.alertAdmin(before + size);
    }
    return toAttachmentView(saved, actor, true);
  }

  async list(
    actor: AuthUser,
    query: ListAttachmentsQuery,
  ): Promise<AttachmentView[]> {
    const editable = await this.requireReadable(
      actor,
      query.ownerType,
      query.ownerId,
    );
    const rows = await this.prisma.attachment.findMany({
      where: {
        ownerType: query.ownerType,
        [OWNER_COLUMN[query.ownerType]]: query.ownerId,
        ...liveAttachment,
      },
      include: attachmentInclude,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => toAttachmentView(r, actor, editable));
  }

  async download(actor: AuthUser, id: string): Promise<DownloadTicket> {
    const row = await this.getReadable(actor, id);
    const url = await this.storage.driver.presignDownload(
      row.storageKey,
      { contentType: row.mimeType, fileName: row.originalName },
      LINK_TTL_SECONDS,
    );
    return {
      url,
      expiresAt: new Date(Date.now() + LINK_TTL_SECONDS * 1000).toISOString(),
    };
  }

  /** Uploader or Admin, while the owner can still change. Kept 30 days. */
  async remove(actor: AuthUser, id: string): Promise<void> {
    const row = await this.getReadable(actor, id);
    const ownerId = ownerIdOf(row);
    const editable = ownerId
      ? await this.requireReadable(actor, row.ownerType, ownerId)
      : true;
    if (!toAttachmentView(row, actor, editable).canDelete) {
      throw new BadRequestException('You cannot delete this file.');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.attachment.update({
        where: { id },
        data: { deletedAt: new Date(), deletedById: actor.id },
      });
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'attachment.deleted',
          entityType: 'attachment',
          entityId: id,
          projectId: await this.projectIdOf(tx, row),
          metadata: { name: row.originalName, ownerType: row.ownerType },
        },
        tx,
      );
    });
  }

  async usage(): Promise<StorageUsage> {
    const result = await this.prisma.attachment.aggregate({
      where: { purgedAt: null, uploadedAt: { not: null } },
      _sum: { sizeBytes: true },
      _count: true,
    });
    return {
      totalBytes: result._sum.sizeBytes ?? 0,
      fileCount: result._count,
      alertBytes: STORAGE_ALERT_BYTES,
    };
  }

  // -------------------------------------------------------------------------

  private async totalBytes(): Promise<number> {
    return (await this.usage()).totalBytes;
  }

  private async alertAdmin(totalBytes: number): Promise<void> {
    const admins = await this.prisma.user.findMany({
      where: { role: 'ADMIN', isActive: true },
      select: { id: true },
    });
    const gb = (totalBytes / 1024 ** 3).toFixed(1);
    this.logger.warn(`Stored files passed the alert level: ${gb} GB`);
    await this.notifications.notify({
      userIds: admins.map((a) => a.id),
      type: 'STORAGE_ALERT',
      entityType: 'STORAGE',
      title: `Stored files have passed 20 GB (now ${gb} GB). Consider cleaning up old files.`,
    });
  }

  /** The file if the caller may read it, otherwise 404. */
  private async getReadable(
    actor: AuthUser,
    id: string,
  ): Promise<AttachmentRow> {
    const row = await this.prisma.attachment.findFirst({
      where: { id, ...liveAttachment },
      include: attachmentInclude,
    });
    if (!row) throw new NotFoundException(NOT_FOUND);
    const ownerId = ownerIdOf(row);
    if (!ownerId) {
      // Not attached yet: only the uploader.
      if (row.uploadedById !== actor.id) throw new NotFoundException(NOT_FOUND);
      return row;
    }
    try {
      await this.requireReadable(actor, row.ownerType, ownerId);
    } catch {
      throw new NotFoundException(NOT_FOUND);
    }
    return row;
  }

  /**
   * 404 unless the caller can see the owner.
   * @returns whether the owner can still change (for delete rights).
   */
  private async requireReadable(
    actor: AuthUser,
    ownerType: AttachmentRow['ownerType'],
    ownerId: string,
  ): Promise<boolean> {
    switch (ownerType) {
      case 'PROJECT': {
        const project = await this.projects.getVisible(actor, ownerId);
        return project.archivedAt === null;
      }
      case 'TASK': {
        const task = await this.tasks.getVisible(actor, ownerId);
        return task.project.archivedAt === null && task.status !== 'COMPLETED';
      }
      case 'TASK_UPDATE': {
        const update = await this.prisma.taskUpdate.findUnique({
          where: { id: ownerId },
          select: { taskId: true },
        });
        if (!update) throw new NotFoundException(NOT_FOUND);
        const task = await this.tasks.getVisible(actor, update.taskId);
        return task.project.archivedAt === null && task.status !== 'COMPLETED';
      }
      case 'MESSAGE': {
        const message = await this.prisma.message.findUnique({
          where: { id: ownerId },
          select: { conversationId: true },
        });
        if (!message) throw new NotFoundException(NOT_FOUND);
        const conversation = await this.conversations.getVisible(
          actor,
          message.conversationId,
        );
        return this.conversations.canSend(actor, conversation);
      }
      case 'ANNOUNCEMENT': {
        const announcement = await this.prisma.announcement.findUnique({
          where: { id: ownerId },
        });
        if (!announcement) throw new NotFoundException(NOT_FOUND);
        if (actor.role === 'ADMIN') return announcement.status !== 'ARCHIVED';
        const visible =
          announcement.status === 'PUBLISHED' &&
          (!announcement.expiresAt || announcement.expiresAt > new Date());
        if (!visible) throw new NotFoundException(NOT_FOUND);
        return false;
      }
    }
  }

  /** Who may add files to an owner that already exists. */
  private async requireAttachable(
    actor: AuthUser,
    ownerType: 'TASK' | 'PROJECT' | 'ANNOUNCEMENT',
    ownerId: string,
  ): Promise<void> {
    if (ownerType === 'ANNOUNCEMENT' && actor.role !== 'ADMIN') {
      throw new NotFoundException('Announcement not found.');
    }
    const editable = await this.requireReadable(actor, ownerType, ownerId);
    if (!editable) {
      throw new BadRequestException(
        ownerType === 'TASK'
          ? 'Files cannot be added to a completed task or an archived project.'
          : ownerType === 'PROJECT'
            ? 'This project is archived. Restore it before adding files.'
            : 'Files cannot be added to an archived announcement.',
      );
    }
  }

  private async projectIdOf(
    tx: Prisma.TransactionClient,
    row: AttachmentRow,
  ): Promise<string | null> {
    if (row.projectId) return row.projectId;
    if (row.taskId) {
      const task = await tx.task.findUnique({
        where: { id: row.taskId },
        select: { projectId: true },
      });
      return task?.projectId ?? null;
    }
    return null;
  }
}
