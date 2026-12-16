'use client';

import Link from 'next/link';
import {
  TASK_STATUS_LABELS,
  type TaskStatus,
  type TaskSummary,
} from '@inteflow/shared';
import { formatDay } from '@/lib/format';
import { PriorityBadge } from '../projects/project-badges';
import { AssigneeProgressList, OverdueBadge } from './task-badges';
import { TaskMarkers } from './task-extras';

const COLUMNS: TaskStatus[] = [
  'TODO',
  'IN_PROGRESS',
  'IN_REVIEW',
  'REVISION_REQUIRED',
  'ON_HOLD',
  'COMPLETED',
];

/**
 * Kanban view of the same tasks as the list. It is read-only grouping:
 * a task changes column only through its workflow buttons (start, submit,
 * review), so the approval rules always apply.
 */
export function TaskBoard({
  tasks,
  showProject,
  includeCompleted,
}: {
  tasks: TaskSummary[];
  showProject: boolean;
  includeCompleted: boolean;
}) {
  const columns = COLUMNS.filter((c) => includeCompleted || c !== 'COMPLETED');
  return (
    <div className="flex gap-4 overflow-x-auto pb-2">
      {columns.map((status) => {
        const list = tasks.filter((t) => t.status === status);
        return (
          <section
            key={status}
            aria-label={TASK_STATUS_LABELS[status]}
            className="flex w-72 shrink-0 flex-col rounded-[var(--radius-card)] border border-border bg-surface"
          >
            <h2 className="flex items-center justify-between px-3 py-2.5 text-xs font-semibold uppercase tracking-wide text-fg-muted">
              {TASK_STATUS_LABELS[status]}
              <span className="rounded-full bg-panel px-2 py-0.5 font-medium tabular-nums text-fg-muted ring-1 ring-border">
                {list.length}
              </span>
            </h2>
            <ul className="flex-1 space-y-2 px-2 pb-2">
              {list.length === 0 && (
                <li className="px-2 py-4 text-center text-xs text-fg-subtle">
                  No tasks
                </li>
              )}
              {list.map((task) => (
                <li key={task.id}>
                  <Link
                    href={`/tasks/${task.id}`}
                    className="block space-y-2 rounded-lg border border-border bg-panel p-3 shadow-sm transition hover:border-royal-300"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-mono text-xs text-royal-700">
                        {task.ref}
                      </span>
                      <PriorityBadge priority={task.priority} />
                    </div>
                    <p className="text-sm font-medium text-fg">{task.title}</p>
                    <TaskMarkers task={task} />
                    {showProject && (
                      <p className="text-xs text-fg-subtle">
                        {task.project.name}
                      </p>
                    )}
                    <p className="flex items-center gap-2 text-xs">
                      <span
                        className={
                          task.isOverdue
                            ? 'font-medium text-red-700'
                            : 'text-fg-muted'
                        }
                      >
                        Due {formatDay(task.dueDate)}
                      </span>
                      {task.isOverdue && <OverdueBadge />}
                    </p>
                    <AssigneeProgressList assignees={task.assignees} />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
