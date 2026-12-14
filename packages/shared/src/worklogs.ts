import type { UserRef } from './projects.js';

/** How many days back a person may still add or change their own logs. */
export const WORK_LOG_EDIT_WINDOW_DAYS = 7;

export interface WorkLogView {
  id: string;
  user: UserRef;
  /** YYYY-MM-DD */
  workDate: string;
  project: { id: string; key: string; name: string };
  task: { id: string; ref: string; title: string } | null;
  summary: string;
  completed: string | null;
  nextSteps: string | null;
  blockers: string | null;
  minutesSpent: number;
  createdAt: string;
  updatedAt: string;
  canEdit: boolean;
}

/** Time logged by one person over a period (Admin Work Reports). */
export interface WorkLogTotal {
  user: UserRef;
  minutes: number;
  entries: number;
  /** Distinct days with at least one entry. */
  days: number;
  /** Entries that mention a blocker. */
  blockers: number;
}

/** Numbers for the dashboard. Every figure is counted from the database. */
export interface DashboardSummary {
  role: 'ADMIN' | 'MEMBER';
  /** YYYY-MM-DD, in the organisation timezone. */
  today: string;
  tasks: {
    open: number;
    inReview: number;
    revisionRequired: number;
    overdue: number;
    dueThisWeek: number;
    completedThisWeek: number;
  };
  /** Admin: active projects. Member: projects they belong to. */
  activeProjects: number;
  /** Minutes logged today (Member: own; Admin: whole team). */
  minutesLoggedToday: number;
}

/** "2h 30m" */
export function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}
