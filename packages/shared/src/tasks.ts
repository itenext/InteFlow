import type { AttachmentView } from './collaboration.js';
import { TaskStatus } from './enums.js';
import type { MilestoneStatus, Priority } from './enums.js';
import type { UserRef } from './projects.js';

/**
 * A task is overdue when its due date (a calendar day, "YYYY-MM-DD") is
 * before today and it is not Completed. A task due today is not overdue.
 * This is a calculated indicator, never a stored workflow status.
 *
 * `today` is today's date ("YYYY-MM-DD") in the organisation's or the
 * user's timezone.
 */
export function isTaskOverdue(
  task: { status: TaskStatus; dueDate: string | null },
  today: string,
): boolean {
  if (!task.dueDate || task.status === TaskStatus.COMPLETED) {
    return false;
  }
  return task.dueDate.slice(0, 10) < today;
}

/** Today's date ("YYYY-MM-DD") in a timezone (default: the runtime's). */
export function todayInTimezone(timezone?: string | null, now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone ?? undefined,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export const TaskReviewType = {
  SUBMISSION: 'SUBMISSION',
  APPROVE: 'APPROVE',
  REQUEST_CHANGES: 'REQUEST_CHANGES',
  REOPEN: 'REOPEN',
} as const;
export type TaskReviewType =
  (typeof TaskReviewType)[keyof typeof TaskReviewType];

export const TASK_REVIEW_LABELS: Record<TaskReviewType, string> = {
  SUBMISSION: 'Submitted for review',
  APPROVE: 'Approved',
  REQUEST_CHANGES: 'Changes requested',
  REOPEN: 'Reopened',
};

/** Workflow actions; which ones apply depends on the role and the status. */
export type TaskAction =
  | 'start'
  | 'submit'
  | 'approve'
  | 'requestChanges'
  | 'reopen'
  | 'hold'
  | 'resume'
  | 'edit'
  | 'assign'
  | 'postUpdate'
  | 'comment'
  /** Add, tick, edit and remove checklist items (assignees and the Admin). */
  | 'checklist';

export const TaskRecurrence = {
  DAILY: 'DAILY',
  WEEKLY: 'WEEKLY',
  MONTHLY: 'MONTHLY',
} as const;
export type TaskRecurrence =
  (typeof TaskRecurrence)[keyof typeof TaskRecurrence];

export const TASK_RECURRENCE_LABELS: Record<TaskRecurrence, string> = {
  DAILY: 'Every day',
  WEEKLY: 'Every week',
  MONTHLY: 'Every month',
};

/** Label colours (a fixed set, checked by the database too). */
export const LABEL_COLORS = [
  'gray',
  'red',
  'orange',
  'amber',
  'emerald',
  'sky',
  'royal',
  'violet',
] as const;
export type LabelColor = (typeof LABEL_COLORS)[number];

export const LABEL_NAME_MAX = 30;
export const LABELS_PER_PROJECT_MAX = 30;
export const LABELS_PER_TASK_MAX = 10;
export const CHECKLIST_ITEM_MAX = 300;
export const CHECKLIST_ITEMS_MAX = 50;
export const DEPENDENCIES_PER_TASK_MAX = 20;

export interface LabelView {
  id: string;
  name: string;
  color: LabelColor;
}

export interface ChecklistItemView {
  id: string;
  text: string;
  done: boolean;
  doneBy: UserRef | null;
  doneAt: string | null;
}

/** Another task, linked from this one. */
export interface TaskLinkView {
  id: string;
  ref: string;
  title: string;
  status: TaskStatus;
}

/**
 * The next date of a repeating task (YYYY-MM-DD). A monthly task due on the
 * 31st falls on the last day of shorter months.
 */
export function nextOccurrenceDate(
  date: string,
  recurrence: TaskRecurrence,
): string {
  const [y, m, d] = date.slice(0, 10).split('-').map(Number) as [
    number,
    number,
    number,
  ];
  let next: Date;
  if (recurrence === 'DAILY') next = new Date(Date.UTC(y, m - 1, d + 1));
  else if (recurrence === 'WEEKLY') next = new Date(Date.UTC(y, m - 1, d + 7));
  else {
    const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    next = new Date(Date.UTC(y, m, Math.min(d, lastDay)));
  }
  return next.toISOString().slice(0, 10);
}

/**
 * An assignee with their own latest reported progress (0-100), or null before
 * their first update. A shared task has no single overall percentage: each
 * person reports their own part. An approved task is 100 for everyone.
 */
export interface TaskAssigneeRef extends UserRef {
  progressPct: number | null;
}

export interface TaskAssigneeView extends TaskAssigneeRef {
  assignedAt: string;
  isActive: boolean;
}

/** A task in lists. Dates are YYYY-MM-DD; timestamps are ISO strings. */
export interface TaskSummary {
  id: string;
  /** e.g. WEB-12 */
  ref: string;
  title: string;
  status: TaskStatus;
  priority: Priority;
  startDate: string | null;
  dueDate: string | null;
  isOverdue: boolean;
  project: { id: string; key: string; name: string; archived: boolean };
  milestone: { id: string; title: string } | null;
  assignees: TaskAssigneeRef[];
  labels: LabelView[];
  /** Checklist progress, or null when the task has no checklist. */
  checklist: { done: number; total: number } | null;
  /** True while a task it is blocked by is not Completed. */
  blocked: boolean;
  recurrence: TaskRecurrence | null;
  submittedAt: string | null;
  completedAt: string | null;
  updatedAt: string;
}

export interface TaskDetail extends Omit<TaskSummary, 'assignees'> {
  description: string | null;
  estimateHours: number | null;
  assignees: TaskAssigneeView[];
  createdBy: UserRef;
  createdAt: string;
  checklistItems: ChecklistItemView[];
  blockedBy: TaskLinkView[];
  blocking: TaskLinkView[];
  watchers: UserRef[];
  /** Whether the signed-in user watches the task. */
  watching: boolean;
  /** The task this one repeats (created when that one was approved). */
  recurredFrom: TaskLinkView | null;
  /** The next occurrence, once this one was approved. */
  nextOccurrence: TaskLinkView | null;
  /** What the signed-in user may do now. */
  allowedActions: TaskAction[];
}

export interface TaskUpdateView {
  id: string;
  author: UserRef;
  summary: string;
  progressPct: number;
  blocker: string | null;
  createdAt: string;
  attachments: AttachmentView[];
}

export interface TaskCommentView {
  id: string;
  author: UserRef;
  /** null when deleted. */
  body: string | null;
  /** People @mentioned in the body, for highlighting. */
  mentions: Pick<UserRef, 'id' | 'name'>[];
  editedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  canEdit: boolean;
  canDelete: boolean;
}

export interface TaskReviewView {
  id: string;
  type: TaskReviewType;
  actor: UserRef;
  note: string | null;
  createdAt: string;
}

export interface TaskAssignmentHistoryView {
  id: string;
  user: UserRef;
  action: 'ADDED' | 'REMOVED';
  actor: UserRef;
  createdAt: string;
}

export interface CalendarItem {
  kind: 'task' | 'milestone';
  id: string;
  title: string;
  /** YYYY-MM-DD */
  date: string;
  project: { id: string; key: string; name: string };
  /** Task ref (e.g. WEB-12); null for milestones. */
  ref: string | null;
  status: TaskStatus | MilestoneStatus;
  isOverdue: boolean;
}
