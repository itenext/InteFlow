import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CHECKLIST_ITEMS_MAX,
  DEPENDENCIES_PER_TASK_MAX,
  LABELS_PER_PROJECT_MAX,
  nextOccurrenceDate,
  type LabelView,
  type TaskDetail,
} from '@inteflow/shared';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import { AuditService } from '../common/audit/audit.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import { ProjectAccessService } from '../projects/project-access.service.js';
import { fromDbDate, toDbDate } from '../projects/project.mapper.js';
import type {
  LabelDto,
  UpdateChecklistItemDto,
} from './dto/task-extras.dto.js';
import { taskRef } from './task.mapper.js';
import { TasksService } from './tasks.service.js';

/**
 * Checklists, "blocked by" links, labels, watchers and repeating tasks.
 *
 * - Checklist: the task's assignees and the Admin, while it is not Completed.
 * - Links and labels: the Admin (they change how the task is planned).
 * - Watching: anyone who can see the task, for themselves only.
 */
@Injectable()
export class TaskExtrasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tasks: TasksService,
    private readonly projects: ProjectAccessService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  // -------------------------------------------------------------------------
  // Checklist
  // -------------------------------------------------------------------------

  async addChecklistItem(
    actor: AuthUser,
    taskId: string,
    text: string,
  ): Promise<TaskDetail> {
    await this.tasks.requireAction(actor, taskId, 'checklist');
    await this.prisma.$transaction(async (tx) => {
      // Lock the task row so two additions get different positions.
      await tx.$queryRaw`SELECT id FROM tasks WHERE id = ${taskId}::uuid FOR UPDATE`;
      const agg = await tx.taskChecklistItem.aggregate({
        where: { taskId },
        _count: true,
        _max: { position: true },
      });
      if (agg._count >= CHECKLIST_ITEMS_MAX) {
        throw new BadRequestException(
          `A checklist can have at most ${CHECKLIST_ITEMS_MAX} items.`,
        );
      }
      await tx.taskChecklistItem.create({
        data: {
          taskId,
          text,
          position: (agg._max.position ?? -1) + 1,
          createdById: actor.id,
        },
      });
    });
    return this.tasks.findOne(actor, taskId);
  }

  async updateChecklistItem(
    actor: AuthUser,
    taskId: string,
    itemId: string,
    dto: UpdateChecklistItemDto,
  ): Promise<TaskDetail> {
    await this.tasks.requireAction(actor, taskId, 'checklist');
    const item = await this.getItem(taskId, itemId);
    const data: Prisma.TaskChecklistItemUncheckedUpdateInput = {};
    if (dto.text !== undefined) data.text = dto.text;
    if (dto.done !== undefined && dto.done !== (item.doneAt !== null)) {
      data.doneAt = dto.done ? new Date() : null;
      data.doneById = dto.done ? actor.id : null;
    }
    if (Object.keys(data).length > 0) {
      await this.prisma.taskChecklistItem.update({
        where: { id: itemId },
        data,
      });
    }
    return this.tasks.findOne(actor, taskId);
  }

  async removeChecklistItem(
    actor: AuthUser,
    taskId: string,
    itemId: string,
  ): Promise<TaskDetail> {
    await this.tasks.requireAction(actor, taskId, 'checklist');
    await this.getItem(taskId, itemId);
    await this.prisma.taskChecklistItem.delete({ where: { id: itemId } });
    return this.tasks.findOne(actor, taskId);
  }

  private async getItem(taskId: string, itemId: string) {
    const item = await this.prisma.taskChecklistItem.findFirst({
      where: { id: itemId, taskId },
    });
    if (!item) throw new NotFoundException('Checklist item not found.');
    return item;
  }

  // -------------------------------------------------------------------------
  // Blocked by
  // -------------------------------------------------------------------------

  async addDependency(
    actor: AuthUser,
    taskId: string,
    blockedById: string,
  ): Promise<TaskDetail> {
    const task = await this.tasks.requireAction(actor, taskId, 'edit');
    if (blockedById === taskId) {
      throw new BadRequestException('A task cannot be blocked by itself.');
    }
    await this.prisma.$transaction(
      async (tx) => {
        const blocker = await tx.task.findFirst({
          where: { id: blockedById, projectId: task.projectId },
          select: { id: true, number: true, title: true },
        });
        if (!blocker) {
          throw new BadRequestException('Pick a task from the same project.');
        }
        const existing = await tx.taskDependency.count({ where: { taskId } });
        if (existing >= DEPENDENCIES_PER_TASK_MAX) {
          throw new BadRequestException(
            `A task can wait on at most ${DEPENDENCIES_PER_TASK_MAX} other tasks.`,
          );
        }
        // No cycles: the blocker must not (indirectly) wait on this task.
        const rows = await tx.$queryRaw<{ found: boolean }[]>`
          WITH RECURSIVE chain(id) AS (
            SELECT blocked_by_id FROM task_dependencies WHERE task_id = ${blockedById}::uuid
            UNION
            SELECT d.blocked_by_id FROM task_dependencies d JOIN chain c ON d.task_id = c.id
          )
          SELECT EXISTS (SELECT 1 FROM chain WHERE id = ${taskId}::uuid) AS found`;
        if (rows[0]?.found) {
          throw new BadRequestException(
            `${task.project.key}-${blocker.number} already waits on this task, so it cannot also block it.`,
          );
        }
        try {
          await tx.taskDependency.create({
            data: { taskId, blockedById, createdById: actor.id },
          });
        } catch (err) {
          if (
            err instanceof Prisma.PrismaClientKnownRequestError &&
            err.code === 'P2002'
          ) {
            throw new ConflictException('This link already exists.');
          }
          throw err;
        }
        await this.audit.record(
          {
            actorId: actor.id,
            action: 'task.dependency_added',
            entityType: 'task',
            entityId: taskId,
            projectId: task.projectId,
            metadata: {
              ref: taskRef(task),
              title: task.title,
              blockedByRef: `${task.project.key}-${blocker.number}`,
            },
          },
          tx,
        );
      },
      // The cycle check must see links added at the same time.
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    return this.tasks.findOne(actor, taskId);
  }

  async removeDependency(
    actor: AuthUser,
    taskId: string,
    blockedById: string,
  ): Promise<TaskDetail> {
    const task = await this.tasks.requireAction(actor, taskId, 'edit');
    await this.prisma.$transaction(async (tx) => {
      const link = await tx.taskDependency.findUnique({
        where: { taskId_blockedById: { taskId, blockedById } },
        include: { blockedBy: { select: { number: true } } },
      });
      if (!link) throw new NotFoundException('Link not found.');
      await tx.taskDependency.delete({
        where: { taskId_blockedById: { taskId, blockedById } },
      });
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'task.dependency_removed',
          entityType: 'task',
          entityId: taskId,
          projectId: task.projectId,
          metadata: {
            ref: taskRef(task),
            title: task.title,
            blockedByRef: `${task.project.key}-${link.blockedBy.number}`,
          },
        },
        tx,
      );
    });
    return this.tasks.findOne(actor, taskId);
  }

  /**
   * After `taskId` was approved: the people on tasks that were waiting only
   * on it can carry on.
   */
  async notifyUnblocked(actor: AuthUser, taskId: string): Promise<void> {
    const waiting = await this.prisma.task.findMany({
      where: {
        status: { not: 'COMPLETED' },
        blockedBy: { some: { blockedById: taskId } },
        // ...and nothing else still open blocks it.
        NOT: {
          blockedBy: {
            some: {
              blockedById: { not: taskId },
              blockedBy: { status: { not: 'COMPLETED' } },
            },
          },
        },
      },
      select: {
        id: true,
        number: true,
        title: true,
        project: { select: { key: true } },
        assignees: { select: { userId: true } },
      },
    });
    for (const t of waiting) {
      await this.notifications.notify({
        userIds: t.assignees.map((a) => a.userId),
        type: 'TASK_UNBLOCKED',
        entityType: 'TASK',
        entityId: t.id,
        title: `${taskRef(t)}: ${t.title} is no longer blocked`,
        actorId: actor.id,
      });
    }
  }

  // -------------------------------------------------------------------------
  // Labels
  // -------------------------------------------------------------------------

  async listLabels(actor: AuthUser, projectId: string): Promise<LabelView[]> {
    await this.projects.getVisible(actor, projectId);
    return this.labelsOf(projectId);
  }

  private async labelsOf(projectId: string): Promise<LabelView[]> {
    const rows = await this.prisma.projectLabel.findMany({
      where: { projectId },
      select: { id: true, name: true, color: true },
      orderBy: { name: 'asc' },
    });
    return rows as LabelView[];
  }

  async createLabel(
    actor: AuthUser,
    projectId: string,
    dto: LabelDto,
  ): Promise<LabelView[]> {
    await this.projects.getEditable(projectId);
    await this.prisma.$transaction(async (tx) => {
      const count = await tx.projectLabel.count({ where: { projectId } });
      if (count >= LABELS_PER_PROJECT_MAX) {
        throw new BadRequestException(
          `A project can have at most ${LABELS_PER_PROJECT_MAX} labels.`,
        );
      }
      const label = await this.saveLabel(() =>
        tx.projectLabel.create({
          data: { projectId, name: dto.name, color: dto.color },
        }),
      );
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'label.created',
          entityType: 'label',
          entityId: label.id,
          projectId,
          metadata: { name: label.name },
        },
        tx,
      );
    });
    return this.labelsOf(projectId);
  }

  async updateLabel(
    actor: AuthUser,
    labelId: string,
    dto: LabelDto,
  ): Promise<LabelView[]> {
    const label = await this.getLabel(labelId);
    await this.projects.getEditable(label.projectId);
    await this.prisma.$transaction(async (tx) => {
      await this.saveLabel(() =>
        tx.projectLabel.update({
          where: { id: labelId },
          data: { name: dto.name, color: dto.color },
        }),
      );
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'label.updated',
          entityType: 'label',
          entityId: labelId,
          projectId: label.projectId,
          before: { name: label.name, color: label.color },
          after: { name: dto.name, color: dto.color },
          metadata: { name: dto.name },
        },
        tx,
      );
    });
    return this.labelsOf(label.projectId);
  }

  async deleteLabel(actor: AuthUser, labelId: string): Promise<LabelView[]> {
    const label = await this.getLabel(labelId);
    await this.projects.getEditable(label.projectId);
    await this.prisma.$transaction(async (tx) => {
      // Removes it from its tasks too (cascade).
      await tx.projectLabel.delete({ where: { id: labelId } });
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'label.deleted',
          entityType: 'label',
          entityId: labelId,
          projectId: label.projectId,
          metadata: { name: label.name },
        },
        tx,
      );
    });
    return this.labelsOf(label.projectId);
  }

  private async getLabel(labelId: string) {
    const label = await this.prisma.projectLabel.findUnique({
      where: { id: labelId },
    });
    if (!label) throw new NotFoundException('Label not found.');
    return label;
  }

  private async saveLabel<T>(save: () => Promise<T>): Promise<T> {
    try {
      return await save();
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        throw new ConflictException(
          'This project already has a label with that name.',
        );
      }
      throw err;
    }
  }

  async setLabels(
    actor: AuthUser,
    taskId: string,
    labelIds: string[],
  ): Promise<TaskDetail> {
    const task = await this.tasks.requireAction(actor, taskId, 'edit');
    await this.prisma.$transaction((tx) =>
      this.applyLabels(tx, actor, task, labelIds),
    );
    return this.tasks.findOne(actor, taskId);
  }

  /** Replaces a task's labels (labels of its own project only). */
  async applyLabels(
    tx: Prisma.TransactionClient,
    actor: AuthUser,
    task: {
      id: string;
      projectId: string;
      number: number;
      title: string;
      project: { key: string };
      labels: { label: { id: string; name: string } }[];
    },
    labelIds: string[],
  ): Promise<void> {
    const wanted = [...new Set(labelIds)];
    const labels = await tx.projectLabel.findMany({
      where: { id: { in: wanted }, projectId: task.projectId },
      select: { id: true, name: true },
    });
    if (labels.length !== wanted.length) {
      throw new BadRequestException('Use labels of this task’s project.');
    }
    const current = new Map(task.labels.map((l) => [l.label.id, l.label]));
    const added = labels.filter((l) => !current.has(l.id));
    const removed = [...current.values()].filter((l) => !wanted.includes(l.id));
    if (added.length === 0 && removed.length === 0) return;
    await tx.taskLabel.deleteMany({
      where: { taskId: task.id, labelId: { in: removed.map((l) => l.id) } },
    });
    await tx.taskLabel.createMany({
      data: added.map((l) => ({ taskId: task.id, labelId: l.id })),
    });
    await this.audit.record(
      {
        actorId: actor.id,
        action: 'task.labels_changed',
        entityType: 'task',
        entityId: task.id,
        projectId: task.projectId,
        metadata: {
          ref: taskRef(task),
          title: task.title,
          added: added.map((l) => l.name),
          removed: removed.map((l) => l.name),
        },
      },
      tx,
    );
  }

  // -------------------------------------------------------------------------
  // Watchers
  // -------------------------------------------------------------------------

  async watch(
    actor: AuthUser,
    taskId: string,
    on: boolean,
  ): Promise<TaskDetail> {
    await this.tasks.requireVisible(actor, taskId);
    if (on) {
      await this.prisma.taskWatcher.upsert({
        where: { taskId_userId: { taskId, userId: actor.id } },
        create: { taskId, userId: actor.id },
        update: {},
      });
    } else {
      await this.prisma.taskWatcher.deleteMany({
        where: { taskId, userId: actor.id },
      });
    }
    return this.tasks.findOne(actor, taskId);
  }

  /** Watchers who can still see the task (active; Admin or project member). */
  async watcherIds(taskId: string, projectId: string): Promise<string[]> {
    const rows = await this.prisma.taskWatcher.findMany({
      where: {
        taskId,
        user: {
          isActive: true,
          OR: [
            { role: 'ADMIN' },
            { projectMemberships: { some: { projectId, removedAt: null } } },
          ],
        },
      },
      select: { userId: true },
    });
    return rows.map((r) => r.userId);
  }

  // -------------------------------------------------------------------------
  // Repeating tasks
  // -------------------------------------------------------------------------

  /**
   * Called inside the approval transaction: creates the next occurrence of a
   * repeating task (once). Dates move by the repeat interval; the checklist
   * starts unticked; assignees who left the project are dropped.
   * Returns the new task, or null when there is nothing to create.
   */
  async createNextOccurrence(
    tx: Prisma.TransactionClient,
    actor: AuthUser,
    taskId: string,
  ): Promise<{
    id: string;
    ref: string;
    title: string;
    assigneeIds: string[];
  } | null> {
    const task = await tx.task.findUnique({
      where: { id: taskId },
      include: {
        nextOccurrence: { select: { id: true } },
        assignees: true,
        labels: true,
        checklist: { orderBy: { position: 'asc' } },
      },
    });
    if (!task?.recurrence || !task.dueDate || task.nextOccurrence) return null;

    const dueDate = nextOccurrenceDate(
      fromDbDate(task.dueDate)!,
      task.recurrence,
    );
    const startDate = task.startDate
      ? nextOccurrenceDate(fromDbDate(task.startDate)!, task.recurrence)
      : null;
    const members = await tx.projectMember.findMany({
      where: {
        projectId: task.projectId,
        removedAt: null,
        userId: { in: task.assignees.map((a) => a.userId) },
        user: { isActive: true, role: 'MEMBER' },
      },
      select: { userId: true },
    });
    const assigneeIds = members.map((m) => m.userId);
    const project = await tx.project.update({
      where: { id: task.projectId },
      data: { taskSequence: { increment: 1 } },
      select: { key: true, taskSequence: true },
    });
    const next = await tx.task.create({
      data: {
        projectId: task.projectId,
        number: project.taskSequence,
        title: task.title,
        description: task.description,
        priority: task.priority,
        startDate: startDate ? toDbDate(startDate) : null,
        dueDate: toDbDate(dueDate),
        estimateHours: task.estimateHours,
        milestoneId: task.milestoneId,
        recurrence: task.recurrence,
        recurredFromId: task.id,
        createdById: actor.id,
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
        labels: {
          create: task.labels.map((l) => ({ labelId: l.labelId })),
        },
        checklist: {
          create: task.checklist.map((i) => ({
            text: i.text,
            position: i.position,
            createdById: actor.id,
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
        entityId: next.id,
        projectId: task.projectId,
        metadata: {
          ref,
          title: next.title,
          repeatsFrom: `${project.key}-${task.number}`,
        },
      },
      tx,
    );
    return { id: next.id, ref, title: next.title, assigneeIds };
  }
}
