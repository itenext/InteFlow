import { BadRequestException, Injectable } from '@nestjs/common';
import type {
  ApiSuccess,
  TaskAssignmentHistoryView,
  TaskDetail,
  TaskReviewView,
  TaskSummary,
  UserRef,
} from '@inteflow/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { AuditService } from '../common/audit/audit.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import { ProjectAccessService } from '../projects/project-access.service.js';
import {
  fromDbDate,
  toDbDate,
  userRefSelect,
} from '../projects/project.mapper.js';
import type { CreateTaskDto, UpdateTaskDto } from './dto/create-task.dto.js';
import type { ListTasksQuery } from './dto/list-tasks.query.js';
import { OrgClockService } from './org-clock.service.js';
import { TaskAccessService } from './task-access.service.js';
import {
  taskInclude,
  taskRef,
  toTaskDetail,
  toTaskSummary,
  type TaskWithDetail,
} from './task.mapper.js';
import {
  assertTaskDates,
  loadAssigneeProgress,
  requireAssignableUsers,
  requireMilestoneInProject,
} from './task-rules.js';
import { allowedActions } from './task-state-machine.js';

const REF_PATTERN = /^([A-Z][A-Z0-9]{1,9})-(\d{1,9})$/;

@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: TaskAccessService,
    private readonly projects: ProjectAccessService,
    private readonly audit: AuditService,
    private readonly clock: OrgClockService,
    private readonly notifications: NotificationsService,
  ) {}

  async list(
    actor: AuthUser,
    query: ListTasksQuery,
  ): Promise<ApiSuccess<TaskSummary[]>> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const today = await this.clock.today();
    const assigneeId =
      query.assigneeId === 'me' ? actor.id : query.assigneeId?.toLowerCase();
    const refMatch = query.search?.toUpperCase().match(REF_PATTERN);

    const where: Prisma.TaskWhereInput = {
      AND: [
        this.access.visibleWhere(actor),
        query.projectId ? { projectId: query.projectId } : {},
        query.milestoneId ? { milestoneId: query.milestoneId } : {},
        query.labelId ? { labels: { some: { labelId: query.labelId } } } : {},
        query.status ? { status: query.status } : {},
        query.scope === 'open' ? { status: { not: 'COMPLETED' } } : {},
        query.priority ? { priority: query.priority } : {},
        assigneeId ? { assignees: { some: { userId: assigneeId } } } : {},
        query.overdue === 'true'
          ? { dueDate: { lt: toDbDate(today) }, status: { not: 'COMPLETED' } }
          : {},
        query.search
          ? {
              OR: [
                { title: { contains: query.search, mode: 'insensitive' } },
                ...(refMatch
                  ? [
                      {
                        number: Number(refMatch[2]),
                        project: { key: refMatch[1] },
                      },
                    ]
                  : []),
              ],
            }
          : {},
      ],
    };
    const [tasks, total] = await this.prisma.$transaction([
      this.prisma.task.findMany({
        where,
        include: taskInclude,
        orderBy: orderBy(query.sort),
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.task.count({ where }),
    ]);
    const progress = await loadAssigneeProgress(
      this.prisma,
      tasks.map((t) => t.id),
    );
    return {
      success: true,
      data: tasks.map((t) => toTaskSummary(t, today, progress.get(t.id))),
      meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    };
  }

  async findOne(actor: AuthUser, id: string): Promise<TaskDetail> {
    const task = await this.access.getVisible(actor, id);
    return this.detail(actor, task);
  }

  async create(actor: AuthUser, dto: CreateTaskDto): Promise<TaskDetail> {
    assertTaskDates(dto.startDate, dto.dueDate);
    assertRecurrence(dto.recurrence, dto.dueDate);
    await this.projects.getEditable(dto.projectId);
    const assigneeIds = [...new Set(dto.assigneeIds ?? [])];
    const labelIds = [...new Set(dto.labelIds ?? [])];

    const created = await this.prisma.$transaction(async (tx) => {
      await requireMilestoneInProject(tx, dto.projectId, dto.milestoneId);
      const names = await requireAssignableUsers(
        tx,
        dto.projectId,
        assigneeIds,
      );
      const labelCount = await tx.projectLabel.count({
        where: { id: { in: labelIds }, projectId: dto.projectId },
      });
      if (labelCount !== labelIds.length) {
        throw new BadRequestException('Use labels of this project.');
      }
      // Row-locking increment: two tasks never get the same number.
      const project = await tx.project.update({
        where: { id: dto.projectId },
        data: { taskSequence: { increment: 1 } },
        select: { key: true, taskSequence: true },
      });
      const task = await tx.task.create({
        data: {
          projectId: dto.projectId,
          number: project.taskSequence,
          title: dto.title,
          description: dto.description ?? null,
          priority: dto.priority ?? 'MEDIUM',
          startDate: dto.startDate ? toDbDate(dto.startDate) : null,
          dueDate: dto.dueDate ? toDbDate(dto.dueDate) : null,
          estimateHours: dto.estimateHours ?? null,
          milestoneId: dto.milestoneId ?? null,
          recurrence: dto.recurrence ?? null,
          createdById: actor.id,
          labels: { create: labelIds.map((labelId) => ({ labelId })) },
          assignees: {
            create: assigneeIds.map((userId) => ({
              userId,
              assignedById: actor.id,
            })),
          },
          assignmentHistory: {
            create: assigneeIds.map((userId) => ({
              userId,
              action: 'ADDED' as const,
              actorId: actor.id,
            })),
          },
        },
      });
      const ref = `${project.key}-${project.taskSequence}`;
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'task.created',
          entityType: 'task',
          entityId: task.id,
          projectId: dto.projectId,
          metadata: {
            ref,
            title: task.title,
            assignees: assigneeIds.map((u) => names.get(u)!),
          },
        },
        tx,
      );
      return { id: task.id, ref, title: task.title };
    });
    await this.notifyAssigned(actor, created, assigneeIds);
    return this.findOne(actor, created.id);
  }

  async update(
    actor: AuthUser,
    id: string,
    dto: UpdateTaskDto,
  ): Promise<TaskDetail> {
    const task = await this.requireAction(actor, id, 'edit');
    const startDate =
      dto.startDate === undefined ? fromDbDate(task.startDate) : dto.startDate;
    const dueDate =
      dto.dueDate === undefined ? fromDbDate(task.dueDate) : dto.dueDate;
    assertTaskDates(startDate, dueDate);
    assertRecurrence(
      dto.recurrence === undefined ? task.recurrence : dto.recurrence,
      dueDate,
    );

    const before = auditView(task);
    await this.prisma.$transaction(async (tx) => {
      if (dto.milestoneId !== undefined) {
        await requireMilestoneInProject(tx, task.projectId, dto.milestoneId);
      }
      const saved = await tx.task.update({
        where: { id },
        data: {
          title: dto.title,
          description: dto.description,
          priority: dto.priority,
          startDate: startDate ? toDbDate(startDate) : null,
          dueDate: dueDate ? toDbDate(dueDate) : null,
          estimateHours: dto.estimateHours,
          milestoneId: dto.milestoneId,
          recurrence: dto.recurrence,
        },
        include: { project: { select: { key: true } } },
      });
      const after = auditView(saved);
      const fields = Object.keys(after).filter(
        (k) =>
          JSON.stringify(after[k as keyof typeof after]) !==
          JSON.stringify(before[k as keyof typeof before]),
      );
      if (fields.length > 0) {
        await this.audit.record(
          {
            actorId: actor.id,
            action: 'task.updated',
            entityType: 'task',
            entityId: id,
            projectId: task.projectId,
            before: pick(before, fields),
            after: pick(after, fields),
            metadata: { ref: taskRef(saved), title: saved.title, fields },
          },
          tx,
        );
      }
    });
    return this.findOne(actor, id);
  }

  /** Replaces the assignee list. Changes are kept in the assignment history. */
  async setAssignees(
    actor: AuthUser,
    id: string,
    userIds: string[],
  ): Promise<TaskDetail> {
    const task = await this.requireAction(actor, id, 'assign');
    const wanted = new Set(userIds);
    const current = new Set(task.assignees.map((a) => a.userId));
    const added = [...wanted].filter((u) => !current.has(u));
    const removed = [...current].filter((u) => !wanted.has(u));
    if (added.length === 0 && removed.length === 0) {
      return this.findOne(actor, id);
    }
    await this.prisma.$transaction(async (tx) => {
      const names = await requireAssignableUsers(tx, task.projectId, added);
      if (removed.length > 0) {
        await tx.taskAssignee.deleteMany({
          where: { taskId: id, userId: { in: removed } },
        });
      }
      if (added.length > 0) {
        await tx.taskAssignee.createMany({
          data: added.map((userId) => ({
            taskId: id,
            userId,
            assignedById: actor.id,
          })),
        });
      }
      await tx.taskAssignmentHistory.createMany({
        data: [
          ...added.map((userId) => ({
            taskId: id,
            userId,
            action: 'ADDED' as const,
            actorId: actor.id,
          })),
          ...removed.map((userId) => ({
            taskId: id,
            userId,
            action: 'REMOVED' as const,
            actorId: actor.id,
          })),
        ],
      });
      const removedNames = task.assignees
        .filter((a) => removed.includes(a.userId))
        .map((a) => a.user.name);
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'task.assignees_changed',
          entityType: 'task',
          entityId: id,
          projectId: task.projectId,
          metadata: {
            ref: taskRef(task),
            title: task.title,
            added: added.map((u) => names.get(u)!),
            removed: removedNames,
          },
        },
        tx,
      );
    });
    await this.notifyAssigned(
      actor,
      { id, ref: taskRef(task), title: task.title },
      added,
    );
    return this.findOne(actor, id);
  }

  private notifyAssigned(
    actor: AuthUser,
    task: { id: string; ref: string; title: string },
    userIds: string[],
  ): Promise<void> {
    return this.notifications.notify({
      userIds,
      type: 'TASK_ASSIGNED',
      entityType: 'TASK',
      entityId: task.id,
      title: `${actor.name} assigned you ${task.ref}: ${task.title}`,
      actorId: actor.id,
    });
  }

  async reviews(actor: AuthUser, id: string): Promise<TaskReviewView[]> {
    await this.access.getVisible(actor, id);
    const rows = await this.prisma.taskReview.findMany({
      where: { taskId: id },
      include: { actor: userRefSelect },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((r) => ({
      id: r.id,
      type: r.type,
      actor: r.actor as UserRef,
      note: r.note,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  async assignmentHistory(
    actor: AuthUser,
    id: string,
  ): Promise<TaskAssignmentHistoryView[]> {
    await this.access.getVisible(actor, id);
    const rows = await this.prisma.taskAssignmentHistory.findMany({
      where: { taskId: id },
      include: { user: userRefSelect, actor: userRefSelect },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((r) => ({
      id: r.id,
      action: r.action,
      user: r.user as UserRef,
      actor: r.actor as UserRef,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  /** The task if the actor can see it, otherwise 404. */
  requireVisible(actor: AuthUser, id: string): Promise<TaskWithDetail> {
    return this.access.getVisible(actor, id);
  }

  /** The visible task, if the actor may perform `action` on it now. */
  async requireAction(
    actor: AuthUser,
    id: string,
    action: TaskDetail['allowedActions'][number],
  ): Promise<TaskWithDetail> {
    const task = await this.access.getVisible(actor, id);
    if (!this.actionsFor(actor, task).includes(action)) {
      throw new BadRequestException(notAllowedMessage(action, task));
    }
    return task;
  }

  actionsFor(actor: AuthUser, task: TaskWithDetail) {
    return allowedActions(
      { role: actor.role, isAssignee: this.access.isAssignee(actor, task) },
      {
        status: task.status,
        statusBeforeHold: task.statusBeforeHold,
        projectArchived: task.project.archivedAt !== null,
      },
    );
  }

  async detail(actor: AuthUser, task: TaskWithDetail): Promise<TaskDetail> {
    const [today, progress] = await Promise.all([
      this.clock.today(),
      loadAssigneeProgress(this.prisma, [task.id]),
    ]);
    return toTaskDetail(
      task,
      today,
      progress.get(task.id),
      this.actionsFor(actor, task),
      actor.id,
    );
  }
}

function notAllowedMessage(action: string, task: TaskWithDetail): string {
  if (task.project.archivedAt) {
    return 'This project is archived. Restore it before changing its tasks.';
  }
  if (
    task.status === 'COMPLETED' &&
    (action === 'edit' || action === 'assign')
  ) {
    return 'Completed tasks cannot be changed. Reopen the task first.';
  }
  return 'This action is not available for this task right now.';
}

function orderBy(
  sort: ListTasksQuery['sort'],
): Prisma.TaskOrderByWithRelationInput[] {
  switch (sort) {
    case 'due':
      return [
        { dueDate: { sort: 'asc', nulls: 'last' } },
        { createdAt: 'asc' },
      ];
    case 'priority':
      return [
        { priority: 'desc' },
        { dueDate: { sort: 'asc', nulls: 'last' } },
      ];
    case 'created':
      return [{ createdAt: 'desc' }];
    default:
      return [{ updatedAt: 'desc' }, { id: 'asc' }];
  }
}

function assertRecurrence(
  recurrence: string | null | undefined,
  dueDate: string | null | undefined,
): void {
  if (recurrence && !dueDate) {
    throw new BadRequestException(
      'A repeating task needs a due date, so the next one can be planned.',
    );
  }
}

function auditView(task: {
  title: string;
  description: string | null;
  priority: string;
  startDate: Date | null;
  dueDate: Date | null;
  estimateHours: Prisma.Decimal | null;
  milestoneId: string | null;
  recurrence: string | null;
}) {
  return {
    title: task.title,
    description: task.description,
    priority: task.priority,
    startDate: fromDbDate(task.startDate),
    dueDate: fromDbDate(task.dueDate),
    estimateHours:
      task.estimateHours === null ? null : Number(task.estimateHours),
    milestoneId: task.milestoneId,
    recurrence: task.recurrence,
  };
}

function pick(view: Record<string, unknown>, fields: string[]) {
  return Object.fromEntries(
    fields.map((f) => [f, view[f] ?? null]),
  ) as Prisma.InputJsonValue;
}
