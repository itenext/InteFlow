import {
  isTaskOverdue,
  type TaskAssigneeView,
  type TaskDetail,
  type TaskSummary,
  type UserRef,
} from '@inteflow/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { fromDbDate, userRefSelect } from '../projects/project.mapper.js';

/** What a task list or detail query loads. */
export const taskInclude = {
  project: { select: { id: true, key: true, name: true, archivedAt: true } },
  milestone: { select: { id: true, title: true } },
  assignees: {
    include: {
      user: { select: { id: true, name: true, role: true, isActive: true } },
    },
    orderBy: { assignedAt: 'asc' },
  },
} satisfies Prisma.TaskInclude;

export type TaskWithRelations = Prisma.TaskGetPayload<{
  include: typeof taskInclude;
}>;

export const taskDetailInclude = {
  ...taskInclude,
  createdBy: userRefSelect,
} satisfies Prisma.TaskInclude;

export type TaskWithDetail = Prisma.TaskGetPayload<{
  include: typeof taskDetailInclude;
}>;

export function taskRef(task: { number: number; project: { key: string } }) {
  return `${task.project.key}-${task.number}`;
}

const userRef = (u: { id: string; name: string; role: UserRef['role'] }) => ({
  id: u.id,
  name: u.name,
  role: u.role,
});

export function toTaskSummary(
  task: TaskWithRelations,
  today: string,
): TaskSummary {
  const dueDate = fromDbDate(task.dueDate);
  return {
    id: task.id,
    ref: taskRef(task),
    title: task.title,
    status: task.status,
    priority: task.priority,
    startDate: fromDbDate(task.startDate),
    dueDate,
    progressPct: task.progressPct,
    isOverdue: isTaskOverdue({ status: task.status, dueDate }, today),
    project: {
      id: task.project.id,
      key: task.project.key,
      name: task.project.name,
      archived: task.project.archivedAt !== null,
    },
    milestone: task.milestone,
    assignees: task.assignees.map((a) => userRef(a.user)),
    submittedAt: task.submittedAt?.toISOString() ?? null,
    completedAt: task.completedAt?.toISOString() ?? null,
    updatedAt: task.updatedAt.toISOString(),
  };
}

export function toTaskDetail(
  task: TaskWithDetail,
  today: string,
  progressByUser: Map<string, number>,
  allowedActions: TaskDetail['allowedActions'],
): TaskDetail {
  const summary = toTaskSummary(task, today);
  const assignees: TaskAssigneeView[] = task.assignees.map((a) => ({
    ...userRef(a.user),
    isActive: a.user.isActive,
    assignedAt: a.assignedAt.toISOString(),
    // An approved task is done for everyone on it.
    progressPct:
      task.status === 'COMPLETED'
        ? 100
        : (progressByUser.get(a.userId) ?? null),
  }));
  return {
    ...summary,
    assignees,
    description: task.description,
    estimateHours:
      task.estimateHours === null ? null : Number(task.estimateHours),
    createdBy: task.createdBy as UserRef,
    createdAt: task.createdAt.toISOString(),
    allowedActions,
  };
}
