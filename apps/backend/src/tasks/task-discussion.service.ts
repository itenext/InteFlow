import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  MentionCandidate,
  TaskCommentView,
  TaskUpdateView,
  UserRef,
} from '@inteflow/shared';
import { PrismaService } from '../database/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { MentionsService } from '../notifications/mentions.service.js';
import {
  attachmentInclude,
  linkUploadedFiles,
  liveAttachment,
  toAttachmentView,
} from '../collaboration/attachment.mapper.js';
import { AuditService } from '../common/audit/audit.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import { userRefSelect } from '../projects/project.mapper.js';
import type { CommentDto, CreateTaskUpdateDto } from './dto/workflow.dto.js';
import { taskRef } from './task.mapper.js';
import { TaskExtrasService } from './task-extras.service.js';
import { TasksService } from './tasks.service.js';

/** Progress updates (by assignees) and comments (by anyone who can see). */
@Injectable()
export class TaskDiscussionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tasks: TasksService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly mentions: MentionsService,
    private readonly extras: TaskExtrasService,
  ) {}

  /** Who can be @mentioned on a task: everyone who can see it. */
  async people(actor: AuthUser, taskId: string): Promise<MentionCandidate[]> {
    const task = await this.tasks.requireVisible(actor, taskId);
    return this.taskPeople(task.projectId);
  }

  private async taskPeople(projectId: string): Promise<MentionCandidate[]> {
    const rows = await this.prisma.user.findMany({
      where: {
        isActive: true,
        OR: [
          { role: 'ADMIN' },
          { projectMemberships: { some: { projectId, removedAt: null } } },
        ],
      },
      select: { id: true, name: true, role: true },
      orderBy: { name: 'asc' },
    });
    return rows;
  }

  /** Sends MENTIONED to people newly mentioned in a comment. */
  private async notifyMentions(
    actor: AuthUser,
    task: Parameters<typeof taskRef>[0] & { id: string; title: string },
    ids: string[],
  ): Promise<void> {
    await this.notifications.notify({
      userIds: ids,
      type: 'MENTIONED',
      entityType: 'TASK',
      entityId: task.id,
      title: `${actor.name} mentioned you on ${taskRef(task)}: ${task.title}`,
      actorId: actor.id,
    });
  }

  async listUpdates(
    actor: AuthUser,
    taskId: string,
  ): Promise<TaskUpdateView[]> {
    const task = await this.tasks.requireVisible(actor, taskId);
    const editable =
      task.project.archivedAt === null && task.status !== 'COMPLETED';
    const rows = await this.prisma.taskUpdate.findMany({
      where: { taskId },
      include: {
        user: userRefSelect,
        attachments: {
          where: liveAttachment,
          include: attachmentInclude,
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => ({
      id: r.id,
      author: r.user as UserRef,
      summary: r.summary,
      progressPct: r.progressPct,
      blocker: r.blocker,
      createdAt: r.createdAt.toISOString(),
      attachments: r.attachments.map((a) =>
        toAttachmentView(a, actor, editable),
      ),
    }));
  }

  async postUpdate(
    actor: AuthUser,
    taskId: string,
    dto: CreateTaskUpdateDto,
  ): Promise<TaskUpdateView[]> {
    const task = await this.tasks.requireAction(actor, taskId, 'postUpdate');
    await this.prisma.$transaction(async (tx) => {
      const update = await tx.taskUpdate.create({
        data: {
          taskId,
          userId: actor.id,
          summary: dto.summary,
          progressPct: dto.progressPct,
          blocker: dto.blocker ?? null,
        },
      });
      await linkUploadedFiles(
        tx,
        actor,
        dto.attachmentIds,
        'TASK_UPDATE',
        update.id,
      );
    });
    const admins = await this.prisma.user.findMany({
      where: { role: 'ADMIN', isActive: true },
      select: { id: true },
    });
    await this.notifications.notify({
      userIds: admins.map((a) => a.id),
      type: 'TASK_UPDATE_POSTED',
      entityType: 'TASK',
      entityId: taskId,
      title: `${actor.name} posted an update on ${taskRef(task)} (${dto.progressPct}%)${dto.blocker ? ' with a blocker' : ''}`,
      actorId: actor.id,
    });
    return this.listUpdates(actor, taskId);
  }

  async listComments(
    actor: AuthUser,
    taskId: string,
  ): Promise<TaskCommentView[]> {
    const task = await this.tasks.requireVisible(actor, taskId);
    const archived = task.project.archivedAt !== null;
    const rows = await this.prisma.taskComment.findMany({
      where: { taskId },
      include: { author: userRefSelect },
      orderBy: { createdAt: 'asc' },
    });
    const names = await this.mentions.names(rows.flatMap((r) => r.mentionIds));
    return rows.map((c) => {
      const deleted = c.deletedAt !== null;
      const own = c.authorId === actor.id;
      return {
        id: c.id,
        author: c.author as UserRef,
        body: deleted ? null : c.body,
        mentions: deleted ? [] : this.mentions.refs(c.mentionIds, names),
        editedAt: c.editedAt?.toISOString() ?? null,
        deletedAt: c.deletedAt?.toISOString() ?? null,
        createdAt: c.createdAt.toISOString(),
        canEdit: !deleted && !archived && own,
        canDelete: !deleted && !archived && (own || actor.role === 'ADMIN'),
      };
    });
  }

  async addComment(
    actor: AuthUser,
    taskId: string,
    dto: CommentDto,
  ): Promise<TaskCommentView[]> {
    const task = await this.tasks.requireAction(actor, taskId, 'comment');
    const mentionIds = this.mentions.filter(
      dto.mentionIds,
      (await this.taskPeople(task.projectId)).map((p) => p.id),
      actor.id,
    );
    await this.prisma.taskComment.create({
      data: { taskId, authorId: actor.id, body: dto.body, mentionIds },
    });
    await this.notifyMentions(actor, task, mentionIds);
    const mentioned = new Set(mentionIds);
    const admins = await this.prisma.user.findMany({
      where: { role: 'ADMIN', isActive: true },
      select: { id: true },
    });
    await this.notifications.notify({
      // Mentioned people already got a notification for this comment.
      userIds: [
        ...new Set([
          ...task.assignees.map((a) => a.userId),
          ...admins.map((a) => a.id),
          ...(await this.extras.watcherIds(taskId, task.projectId)),
        ]),
      ].filter((id) => !mentioned.has(id)),
      type: 'TASK_COMMENTED',
      entityType: 'TASK',
      entityId: taskId,
      title: `${actor.name} commented on ${taskRef(task)}: ${task.title}`,
      actorId: actor.id,
    });
    return this.listComments(actor, taskId);
  }

  async editComment(
    actor: AuthUser,
    taskId: string,
    commentId: string,
    dto: CommentDto,
  ): Promise<TaskCommentView[]> {
    const task = await this.tasks.requireAction(actor, taskId, 'comment');
    const comment = await this.getComment(taskId, commentId);
    if (comment.authorId !== actor.id) {
      throw new ForbiddenException('You can only edit your own comments.');
    }
    const mentionIds = this.mentions.filter(
      dto.mentionIds,
      (await this.taskPeople(task.projectId)).map((p) => p.id),
      actor.id,
    );
    await this.prisma.taskComment.update({
      where: { id: commentId },
      data: { body: dto.body, mentionIds, editedAt: new Date() },
    });
    // Only people added by this edit hear about it.
    const before = new Set(comment.mentionIds);
    await this.notifyMentions(
      actor,
      task,
      mentionIds.filter((id) => !before.has(id)),
    );
    return this.listComments(actor, taskId);
  }

  /** Soft delete: the comment shows as deleted. Author or Admin. */
  async deleteComment(
    actor: AuthUser,
    taskId: string,
    commentId: string,
  ): Promise<TaskCommentView[]> {
    const task = await this.tasks.requireAction(actor, taskId, 'comment');
    const comment = await this.getComment(taskId, commentId);
    if (comment.authorId !== actor.id && actor.role !== 'ADMIN') {
      throw new ForbiddenException('You can only delete your own comments.');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.taskComment.update({
        where: { id: commentId },
        data: { deletedAt: new Date() },
      });
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'task.comment_deleted',
          entityType: 'task_comment',
          entityId: commentId,
          projectId: task.projectId,
          before: { body: comment.body, authorId: comment.authorId },
          metadata: { ref: taskRef(task), title: task.title },
        },
        tx,
      );
    });
    return this.listComments(actor, taskId);
  }

  private async getComment(taskId: string, commentId: string) {
    const comment = await this.prisma.taskComment.findFirst({
      where: { id: commentId, taskId },
    });
    if (!comment) throw new NotFoundException('Comment not found.');
    if (comment.deletedAt) {
      throw new BadRequestException('This comment was deleted.');
    }
    return comment;
  }
}
