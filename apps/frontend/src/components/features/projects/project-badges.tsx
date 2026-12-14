import {
  MILESTONE_STATUS_LABELS,
  PRIORITY_LABELS,
  PROJECT_STATUS_LABELS,
  type MilestoneStatus,
  type Priority,
  type ProjectStatus,
} from '@inteflow/shared';
import { cn } from '@/lib/cn';

const pill =
  'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset';

const STATUS_STYLES: Record<ProjectStatus, string> = {
  PLANNED: 'bg-slate-100 text-slate-700 ring-slate-500/20',
  ACTIVE: 'bg-royal-50 text-royal-700 ring-royal-600/20',
  ON_HOLD: 'bg-amber-50 text-amber-800 ring-amber-600/20',
  COMPLETED: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  ARCHIVED: 'bg-slate-100 text-slate-500 ring-slate-400/20',
};

const PRIORITY_STYLES: Record<Priority, string> = {
  LOW: 'text-slate-600 ring-slate-400/30',
  MEDIUM: 'text-sky-700 ring-sky-600/25',
  HIGH: 'text-orange-700 ring-orange-600/25',
  CRITICAL: 'bg-red-50 text-red-700 ring-red-600/25',
};

const MILESTONE_STYLES: Record<MilestoneStatus, string> = {
  PLANNED: STATUS_STYLES.PLANNED,
  IN_PROGRESS: STATUS_STYLES.ACTIVE,
  COMPLETED: STATUS_STYLES.COMPLETED,
};

export function ProjectStatusBadge({ status }: { status: ProjectStatus }) {
  return (
    <span className={cn(pill, STATUS_STYLES[status])}>
      {PROJECT_STATUS_LABELS[status]}
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  return (
    <span className={cn(pill, PRIORITY_STYLES[priority])}>
      {PRIORITY_LABELS[priority]} priority
    </span>
  );
}

export function MilestoneStatusBadge({ status }: { status: MilestoneStatus }) {
  return (
    <span className={cn(pill, MILESTONE_STYLES[status])}>
      {MILESTONE_STATUS_LABELS[status]}
    </span>
  );
}

/** Milestones completed out of total, as a thin bar. */
export function MilestoneProgress({
  completed,
  total,
}: {
  completed: number;
  total: number;
}) {
  if (total === 0) {
    return <p className="text-xs text-slate-500">No milestones yet</p>;
  }
  const percent = Math.round((completed / total) * 100);
  return (
    <div>
      <div className="flex justify-between text-xs text-slate-500">
        <span>Milestones</span>
        <span>
          {completed} of {total}
        </span>
      </div>
      <div
        className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100"
        role="progressbar"
        aria-label="Milestones completed"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className="h-full rounded-full bg-royal-600"
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}
