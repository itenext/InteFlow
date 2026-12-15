import type { ActivityEntry, UserRef } from './projects.js';

type ProjectStatusKey =
  'PLANNED' | 'ACTIVE' | 'ON_HOLD' | 'COMPLETED' | 'ARCHIVED';
type TaskStatusKey =
  | 'TODO'
  | 'IN_PROGRESS'
  | 'ON_HOLD'
  | 'IN_REVIEW'
  | 'REVISION_REQUIRED'
  | 'COMPLETED';
type PriorityKey = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

/** A task in report lists and CSV files. */
export interface ReportTaskRow {
  id: string;
  ref: string;
  title: string;
  project: { id: string; key: string; name: string };
  status: TaskStatusKey;
  priority: PriorityKey;
  assignees: UserRef[];
  /** YYYY-MM-DD */
  dueDate: string | null;
  isOverdue: boolean;
  submittedAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

/** One project's progress. Tasks are counted once each. */
export interface ProjectProgressRow {
  project: {
    id: string;
    key: string;
    name: string;
    status: ProjectStatusKey;
    priority: PriorityKey;
    /** YYYY-MM-DD */
    targetDate: string | null;
  };
  owner: UserRef;
  memberCount: number;
  tasks: {
    total: number;
    completed: number;
    inReview: number;
    open: number;
    overdue: number;
  };
  /** Completed tasks / all tasks, 0–100; null when there are no tasks. */
  completionPct: number | null;
  milestones: { total: number; completed: number };
}

/**
 * Open work per Team Member. A shared task appears in the row of every
 * assignee, so these rows do not add up to the organisation total.
 */
export interface WorkloadRow {
  user: UserRef;
  open: number;
  todo: number;
  inProgress: number;
  inReview: number;
  revisionRequired: number;
  onHold: number;
  overdue: number;
  /** Open tasks due in the next 7 days. */
  dueSoon: number;
  /** Tasks completed in the period. */
  completed: number;
  /** Minutes in work logs in the period. */
  minutesLogged: number;
}

export interface TrendPoint {
  /** Monday of the week, YYYY-MM-DD */
  weekStart: string;
  created: number;
  completed: number;
}

/** The Admin dashboard and Reports overview. */
export interface ReportsOverview {
  today: string;
  projects: Record<ProjectStatusKey, number>;
  tasks: {
    /** Tasks in projects that are not archived, each counted once. */
    total: number;
    byStatus: Record<TaskStatusKey, number>;
    /** Open tasks by priority. */
    byPriority: Record<PriorityKey, number>;
    overdue: number;
  };
  upcoming: ReportTaskRow[];
  awaitingReview: ReportTaskRow[];
  workload: WorkloadRow[];
  trend: TrendPoint[];
  projectProgress: ProjectProgressRow[];
  recentActivity: (ActivityEntry & {
    project: { id: string; name: string } | null;
  })[];
  recentAnnouncements: { id: string; title: string; publishedAt: string }[];
}

export const MY_ACTIVITY_KINDS = [
  'ASSIGNED',
  'UNASSIGNED',
  'UPDATE',
  'SUBMITTED',
  'APPROVED',
  'CHANGES_REQUESTED',
  'REOPENED',
  'COMMENT',
  'WORK_LOG',
] as const;
export type MyActivityKind = (typeof MY_ACTIVITY_KINDS)[number];

/** One entry in a person's own activity history. */
export interface MyActivityItem {
  id: string;
  kind: MyActivityKind;
  at: string;
  task: { id: string; ref: string; title: string } | null;
  project: { id: string; name: string } | null;
  /** Who did it, when it was not the person themselves (e.g. the reviewer). */
  actor: UserRef | null;
  /** Short text: the update, feedback, comment or work summary. */
  text: string | null;
}

/** Ready-made task lists in Reports. */
export const REPORT_TASK_VIEWS = [
  'all',
  'overdue',
  'pending-review',
  'completed',
] as const;
export type ReportTaskView = (typeof REPORT_TASK_VIEWS)[number];

/** A person's own tasks in My Activity. */
export const MY_TASK_VIEWS = ['pending', 'completed'] as const;
export type MyTaskView = (typeof MY_TASK_VIEWS)[number];

/** Time logged over a period. A Team Member only ever sees their own. */
export interface WorkLogReport {
  /** YYYY-MM-DD */
  from: string;
  to: string;
  totalMinutes: number;
  entries: number;
  byPerson: {
    user: UserRef;
    minutes: number;
    entries: number;
    days: number;
    blockers: number;
  }[];
  byProject: {
    project: { id: string; key: string; name: string };
    minutes: number;
  }[];
  byDay: { date: string; minutes: number }[];
}

/** Longest period one report covers, in days. */
export const MAX_REPORT_DAYS = 366;

export const MY_ACTIVITY_LABELS: Record<MyActivityKind, string> = {
  ASSIGNED: 'Assigned',
  UNASSIGNED: 'Unassigned',
  UPDATE: 'Progress update',
  SUBMITTED: 'Submitted for review',
  APPROVED: 'Approved',
  CHANGES_REQUESTED: 'Changes requested',
  REOPENED: 'Reopened',
  COMMENT: 'Comment',
  WORK_LOG: 'Work log',
};
