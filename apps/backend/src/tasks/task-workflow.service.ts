import { BadRequestException, Injectable } from '@nestjs/common';
import type { TaskDetail, TaskStatus } from '@inteflow/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import {
  AuditService,
  type AuditAction,
} from '../common/audit/audit.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import { TaskAccessService } from './task-access.service.js';
import { TaskExtrasService } from './task-extras.service.js';
import { taskRef } from './task.mapper.js';
import { nextStatus, type TransitionAction } from './task-state-machine.js';
import { TasksService } from './tasks.service.js';

const AUDIT: Record<TransitionAction, AuditAction> = {
  start: 'task.started',
  submit: 'task.submitted',
  approve: 'task.approved',
  requestChanges: 'task.changes_requested',
  reopen: 'task.reopened',
  hold: 'task.held',
  resume: 'task.resumed',
};

/**
 * Applies workflow actions. Each runs in one transaction that locks the
 * task row (SELECT ... FOR UPDATE), re-checks the transition against the
 * locked status, writes any review record, updates the task and writes the
 * audit log. Two Admins reviewing at once cannot both succeed.
 */
@Injectable()
export class TaskWorkflowService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: TaskAccessService,
    private readonly tasks: TasksService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly extras: TaskExtrasService,
  ) {}

  start(actor: AuthUser, id: string) {
    return this.transition(actor, id, 'start');
  }

  submit(actor: AuthUser, id: string, summary: string) {
    return this.transition(actor, id, 'submit', summary);
  }

  review(
    actor: AuthUser,
    id: string,
    decision: 'APPROVE' | 'REQUEST_CHANGES',
    feedback?: string | null,
  ) {
    if (decision === 'REQUEST_CHANGES' && !feedback?.trim()) {
      throw new BadRequestException(
        'Feedback is required when requesting changes.',
      );
    }
    return this.transition(
      actor,
      id,
      decision === 'APPROVE' ? 'approve' : 'requestChanges',
      feedback ?? null,
    );
  }

  reopen(actor: AuthUser, id: string, reason: string) {
    return this.transition(actor, id, 'reopen', reason);
  }

  hold(actor: AuthUser, id: string, reason?: string | null) {
    return this.transition(actor, id, 'hold', reason ?? null);
  }

  resume(actor: AuthUser, id: string) {
    return this.transition(actor, id, 'resume');
  }

  private async transition(
    actor: AuthUser,
    id: string,
    action: TransitionAction,
    note: string | null = null,
  ): Promise<TaskDetail> {
    // Visibility first (404 for people who cannot see the task).
    const visible = await this.access.getVisible(actor, id);
    const isAssignee = this.access.isAssignee(actor, visible);

    const next = await this.prisma.$transaction(async (tx) => {
      const [locked] = await tx.$queryRaw<
        { status: TaskStatus; status_before_hold: TaskStatus | null }[]
      >`SELECT status, status_before_hold FROM tasks WHERE id = ${id}::uuid FOR UPDATE`;
      if (!locked) throw new BadRequestException('Task not found.');

      const to = nextStatus(
        action,
        { role: actor.role, isAssignee },
        {
          status: locked.status,
          statusBeforeHold: locked.status_before_hold,
          projectArchived: visible.project.archivedAt !== null,
        },
      );
      if (!to) {
        throw new BadRequestException(
          deniedMessage(action, locked.status, actor.role, isAssignee),
        );
      }

      const now = new Date();
      // Scalar (unchecked) input so the status and its review id are written
      // in one UPDATE statement, which the CHECK constraint requires.
      const data: Prisma.TaskUncheckedUpdateInput = { status: to };
      const reviewType = {
        submit: 'SUBMISSION',
        approve: 'APPROVE',
        requestChanges: 'REQUEST_CHANGES',
        reopen: 'REOPEN',
      } as const;

      if (action in reviewType) {
        const review = await tx.taskReview.create({
          data: {
            taskId: id,
            type: reviewType[action as keyof typeof reviewType],
            actorId: actor.id,
            note,
          },
        });
        if (action === 'approve') {
          data.completedAt = now;
          data.completedByReviewId = review.id;
        }
      }
      if (action === 'submit') data.submittedAt = now;
      if (action === 'reopen') {
        data.completedAt = null;
        data.completedByReviewId = null;
      }
      if (action === 'hold') data.statusBeforeHold = locked.status;
      if (action === 'resume') data.statusBeforeHold = null;

      await tx.task.update({ where: { id }, data });
      await this.audit.record(
        {
          actorId: actor.id,
          action: AUDIT[action],
          entityType: 'task',
          entityId: id,
          projectId: visible.projectId,
          before: { status: locked.status },
          after: { status: to },
          metadata: {
            ref: taskRef(visible),
            title: visible.title,
            ...(note ? { note } : {}),
          },
        },
        tx,
      );
      // A repeating task: plan the next one when this one is approved.
      return action === 'approve'
        ? this.extras.createNextOccurrence(tx, actor, id)
        : null;
    });
    await this.notify(actor, action, visible, note);
    if (action === 'approve') {
      await this.extras.notifyUnblocked(actor, id);
      if (next) {
        await this.notifications.notify({
          userIds: next.assigneeIds,
          type: 'TASK_ASSIGNED',
          entityType: 'TASK',
          entityId: next.id,
          title: `${actor.name} assigned you ${next.ref}: ${next.title} (repeats)`,
          actorId: actor.id,
        });
      }
    }
    return this.tasks.findOne(actor, id);
  }

  /** Tells the right people after the change is saved. */
  private async notify(
    actor: AuthUser,
    action: TransitionAction,
    task: {
      id: string;
      title: string;
      projectId: string;
      assignees: { userId: string }[];
    } & Parameters<typeof taskRef>[0],
    note: string | null,
  ): Promise<void> {
    const ref = `${taskRef(task)}: ${task.title}`;
    // Watchers hear about review outcomes too.
    const assignees = [
      ...new Set([
        ...task.assignees.map((a) => a.userId),
        ...(action === 'submit' || action === 'start'
          ? []
          : await this.extras.watcherIds(task.id, task.projectId)),
      ]),
    ];
    const base = {
      entityType: 'TASK' as const,
      entityId: task.id,
      actorId: actor.id,
    };
    switch (action) {
      case 'submit': {
        const admins = await this.prisma.user.findMany({
          where: { role: 'ADMIN', isActive: true },
          select: { id: true },
        });
        return this.notifications.notify({
          ...base,
          userIds: admins.map((a) => a.id),
          type: 'TASK_SUBMITTED',
          title: `${actor.name} submitted ${ref} for review`,
        });
      }
      case 'approve':
        return this.notifications.notify({
          ...base,
          userIds: assignees,
          type: 'TASK_APPROVED',
          title: `${actor.name} approved ${ref}`,
        });
      case 'requestChanges':
        return this.notifications.notify({
          ...base,
          userIds: assignees,
          type: 'TASK_CHANGES_REQUESTED',
          title: `${actor.name} requested changes on ${ref}${note ? ` — "${note.slice(0, 120)}"` : ''}`,
        });
      case 'reopen':
        return this.notifications.notify({
          ...base,
          userIds: assignees,
          type: 'TASK_REOPENED',
          title: `${actor.name} reopened ${ref}`,
        });
      default:
        return;
    }
  }
}

function deniedMessage(
  action: TransitionAction,
  status: TaskStatus,
  role: string,
  isAssignee: boolean,
): string {
  if (role !== 'ADMIN' && !isAssignee) {
    return 'Only people assigned to this task can do that.';
  }
  if (
    role !== 'ADMIN' &&
    ['approve', 'requestChanges', 'reopen', 'hold', 'resume'].includes(action)
  ) {
    return 'Only the Admin can do that.';
  }
  if (
    (action === 'approve' || action === 'requestChanges') &&
    status !== 'IN_REVIEW'
  ) {
    return 'Only tasks that are In Review can be reviewed.';
  }
  return `This action is not available while the task is ${status.replace('_', ' ').toLowerCase()}.`;
}
