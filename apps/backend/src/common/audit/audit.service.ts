import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../database/prisma.service.js';

/** Audit actions recorded in activity_logs. Add new ones here. */
export type AuditAction =
  | 'auth.login'
  | 'auth.login_failed'
  | 'auth.logout'
  | 'auth.password_changed'
  | 'auth.refresh_token_reuse'
  | 'user.created'
  | 'user.updated'
  | 'user.deactivated'
  | 'user.reactivated'
  | 'user.credentials_reset'
  | 'user.profile_updated'
  | 'admin.bootstrapped'
  | 'project.created'
  | 'project.updated'
  | 'project.archived'
  | 'project.unarchived'
  | 'project.member_added'
  | 'project.member_removed'
  | 'milestone.created'
  | 'milestone.updated'
  | 'milestone.deleted'
  | 'task.created'
  | 'task.updated'
  | 'task.assignees_changed'
  | 'task.started'
  | 'task.submitted'
  | 'task.approved'
  | 'task.changes_requested'
  | 'task.reopened'
  | 'task.held'
  | 'task.resumed'
  | 'task.comment_deleted'
  | 'task.labels_changed'
  | 'task.dependency_added'
  | 'task.dependency_removed'
  | 'label.created'
  | 'label.updated'
  | 'label.deleted'
  | 'work_log.deleted'
  | 'attachment.deleted'
  | 'message.deleted'
  | 'announcement.created'
  | 'announcement.updated'
  | 'announcement.published'
  | 'announcement.archived'
  | 'announcement.deleted'
  | 'settings.updated'
  | 'meeting.created'
  | 'meeting.updated'
  | 'meeting.cancelled'
  | 'doc.created'
  | 'doc.deleted'
  | 'doc.restored';

export interface AuditEntry {
  actorId: string | null;
  action: AuditAction;
  entityType: string;
  entityId?: string | null;
  /** The project this happened in, for the Project Activity feed. */
  projectId?: string | null;
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
  metadata?: Prisma.InputJsonValue;
}

type Db = Pick<PrismaService, 'activityLog'> | Prisma.TransactionClient;

/**
 * Writes the audit trail. Pass the transaction client when the audited
 * change happens inside a transaction, so both commit or fail together.
 */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(entry: AuditEntry, db: Db = this.prisma): Promise<void> {
    await db.activityLog.create({
      data: {
        actorId: entry.actorId,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId ?? null,
        projectId: entry.projectId ?? null,
        before: entry.before,
        after: entry.after,
        metadata: entry.metadata,
      },
    });
  }
}
