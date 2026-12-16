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
  | 'comment';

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
