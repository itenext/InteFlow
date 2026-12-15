import {
  TASK_STATUS_LABELS,
  type TaskAssigneeRef,
  type TaskStatus,
} from '@inteflow/shared';
import { cn } from '@/lib/cn';

const pill =
  'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset';

const STYLES: Record<TaskStatus, string> = {
  TODO: 'bg-slate-100 text-slate-700 ring-slate-500/20',
  IN_PROGRESS: 'bg-royal-50 text-royal-700 ring-royal-600/20',
  ON_HOLD: 'bg-amber-50 text-amber-800 ring-amber-600/20',
  IN_REVIEW: 'bg-violet-50 text-violet-700 ring-violet-600/20',
  REVISION_REQUIRED: 'bg-orange-50 text-orange-700 ring-orange-600/20',
  COMPLETED: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
};

export function TaskStatusBadge({ status }: { status: TaskStatus }) {
  return (
    <span className={cn(pill, STYLES[status])}>
      {TASK_STATUS_LABELS[status]}
    </span>
  );
}

export function OverdueBadge() {
  return (
    <span className={cn(pill, 'bg-red-50 text-red-700 ring-red-600/20')}>
      Overdue
    </span>
  );
}

export function ProgressBar({
  value,
  label = 'Progress',
  className,
}: {
  value: number;
  label?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'h-1.5 overflow-hidden rounded-full bg-slate-100',
        className,
      )}
      role="progressbar"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={cn(
          'h-full rounded-full',
          value === 100 ? 'bg-emerald-500' : 'bg-royal-600',
        )}
        style={{ width: `${value}%` }}
      />
    </div>
  );
}

/**
 * Each assignee's own progress. A shared task has no single overall
 * percentage, so every person is shown on their own line.
 */
export function AssigneeProgressList({
  assignees,
  className,
}: {
  assignees: TaskAssigneeRef[];
  className?: string;
}) {
  if (assignees.length === 0) {
    return <span className="text-xs text-slate-400">No assignees</span>;
  }
  return (
    <ul className={cn('space-y-1', className)}>
      {assignees.map((a) => (
        <li key={a.id} className="flex items-center gap-2 text-xs">
          <span className="w-16 truncate text-slate-600" title={a.name}>
            {a.name.split(' ')[0]}
          </span>
          <ProgressBar
            value={a.progressPct ?? 0}
            label={`${a.name}'s progress`}
            className="flex-1"
          />
          <span className="w-12 text-right text-slate-500">
            {a.progressPct === null ? 'No update' : `${a.progressPct}%`}
          </span>
        </li>
      ))}
    </ul>
  );
}
