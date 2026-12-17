import {
  isTaskOverdue,
  type ChecklistItemView,
  type LabelView,
  type TaskAssigneeView,
  type TaskLinkView,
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
  labels: {
    select: { label: { select: { id: true, name: true, color: true } } },
  },
  checklist: { select: { doneAt: true } },
  blockedBy: { select: { blockedBy: { select: { status: true } } } },
} satisfies Prisma.TaskInclude;

const linkSelect = {
  select: { id: true, number: true, title: true, status: true },
} as const;

export type TaskWithRelations = Prisma.TaskGetPayload<{
  include: typeof taskInclude;
}>;

export const taskDetailInclude = {
  ...taskInclude,
  createdBy: userRefSelect,
  checklist: {
    include: { doneBy: userRefSelect },
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
  },
  blockedBy: {
    select: { blockedBy: linkSelect, createdAt: true },
    orderBy: { createdAt: 'asc' },
  },
  blocking: {
    select: { task: linkSelect, createdAt: true },
    orderBy: { createdAt: 'asc' },
  },
  watchers: { include: { user: userRefSelect }, orderBy: { createdAt: 'asc' } },
  recurredFrom: linkSelect,
  nextOccurrence: linkSelect,
} satisfies Prisma.TaskInclude;

export type TaskWithDetail = Prisma.TaskGetPayload<{
  include: typeof taskDetailInclude;
}>;

/** A task reference typed by a person, e.g. "WEB-12" (upper-case it first). */
export const REF_PATTERN = /^([A-Z][A-Z0-9]{1,9})-(\d{1,9})$/;

export function taskRef(task: { number: number; project: { key: string } }) {
  return `${task.project.key}-${task.number}`;
}

const userRef = (u: { id: string; name: string; role: UserRef['role'] }) => ({
  id: u.id,
  name: u.name,
  role: u.role,
});

/** An assignee's own progress; an approved task is done for everyone on it. */
function assigneeProgress(
  task: { status: TaskWithRelations['status'] },
  progressByUser: Map<string, number> | undefined,
  userId: string,
): number | null {
  if (task.status === 'COMPLETED') return 100;
  return progressByUser?.get(userId) ?? null;
}

export function toTaskSummary(
  task: TaskWithRelations,
  today: string,
  progressByUser: Map<string, number> | undefined,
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
    isOverdue: isTaskOverdue({ status: task.status, dueDate }, today),
    project: {
      id: task.project.id,
      key: task.project.key,
      name: task.project.name,
      archived: task.project.archivedAt !== null,
    },
    milestone: task.milestone,
    assignees: task.assignees.map((a) => ({
      ...userRef(a.user),
      progressPct: assigneeProgress(task, progressByUser, a.userId),
    })),
    labels: task.labels
      .map((l) => l.label as LabelView)
      .sort((a, b) => a.name.localeCompare(b.name)),
    checklist:
      task.checklist.length === 0
        ? null
        : {
            done: task.checklist.filter((i) => i.doneAt !== null).length,
            total: task.checklist.length,
          },
    blocked: task.blockedBy.some((d) => d.blockedBy.status !== 'COMPLETED'),
    recurrence: task.recurrence,
    submittedAt: task.submittedAt?.toISOString() ?? null,
    completedAt: task.completedAt?.toISOString() ?? null,
    updatedAt: task.updatedAt.toISOString(),
  };
}

export function toTaskDetail(
  task: TaskWithDetail,
  today: string,
  progressByUser: Map<string, number> | undefined,
  allowedActions: TaskDetail['allowedActions'],
  viewerId: string,
): TaskDetail {
  const link = (t: {
    id: string;
    number: number;
    title: string;
    status: TaskLinkView['status'];
  }): TaskLinkView => ({
    id: t.id,
    ref: `${task.project.key}-${t.number}`,
    title: t.title,
    status: t.status,
  });
  const checklistItems: ChecklistItemView[] = task.checklist.map((i) => ({
    id: i.id,
    text: i.text,
    done: i.doneAt !== null,
    doneBy: (i.doneBy as UserRef | null) ?? null,
    doneAt: i.doneAt?.toISOString() ?? null,
  }));
  const summary = toTaskSummary(task, today, progressByUser);
  const assignees: TaskAssigneeView[] = task.assignees.map((a) => ({
    ...userRef(a.user),
    isActive: a.user.isActive,
    assignedAt: a.assignedAt.toISOString(),
    progressPct: assigneeProgress(task, progressByUser, a.userId),
  }));
  return {
    ...summary,
    assignees,
    description: task.description,
    estimateHours:
      task.estimateHours === null ? null : Number(task.estimateHours),
    createdBy: task.createdBy as UserRef,
    createdAt: task.createdAt.toISOString(),
    checklistItems,
    blockedBy: task.blockedBy.map((d) => link(d.blockedBy)),
    blocking: task.blocking.map((d) => link(d.task)),
    watchers: task.watchers.map((w) => w.user as UserRef),
    watching: task.watchers.some((w) => w.userId === viewerId),
    recurredFrom: task.recurredFrom ? link(task.recurredFrom) : null,
    nextOccurrence: task.nextOccurrence ? link(task.nextOccurrence) : null,
    allowedActions,
  };
}
