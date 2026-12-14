'use client';

import Link from 'next/link';
import { Pencil, Trash2, TriangleAlert } from 'lucide-react';
import { formatMinutes, type WorkLogView } from '@inteflow/shared';
import { Button } from '@/components/ui/button';
import { formatDay } from '@/lib/format';

/** Logs grouped by day, newest first, with each day's total. */
export function WorkLogList({
  logs,
  showPerson = false,
  onEdit,
  onDelete,
}: {
  logs: WorkLogView[];
  showPerson?: boolean;
  onEdit?: (log: WorkLogView) => void;
  onDelete?: (log: WorkLogView) => void;
}) {
  const days = new Map<string, WorkLogView[]>();
  for (const log of logs) {
    days.set(log.workDate, [...(days.get(log.workDate) ?? []), log]);
  }
  return (
    <div className="space-y-6">
      {[...days.entries()].map(([date, entries]) => (
        <section key={date}>
          <h3 className="flex items-baseline justify-between border-b border-border pb-1 text-sm font-semibold text-navy-900">
            {formatDay(date)}
            {!showPerson && (
              <span className="text-xs font-normal text-slate-500">
                {formatMinutes(entries.reduce((s, l) => s + l.minutesSpent, 0))}{' '}
                logged
              </span>
            )}
          </h3>
          <ul className="divide-y divide-border">
            {entries.map((log) => (
              <li
                key={log.id}
                className="flex flex-col gap-2 py-3 sm:flex-row sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <p className="text-xs text-slate-500">
                    {showPerson && (
                      <span className="font-medium text-navy-900">
                        {log.user.name} ·{' '}
                      </span>
                    )}
                    {log.project.name}
                    {log.task && (
                      <>
                        {' · '}
                        <Link
                          href={`/tasks/${log.task.id}`}
                          className="text-royal-700 hover:underline"
                        >
                          {log.task.ref} {log.task.title}
                        </Link>
                      </>
                    )}
                  </p>
                  <p className="whitespace-pre-line text-sm text-slate-800">
                    {log.summary}
                  </p>
                  {log.completed && (
                    <p className="text-sm text-slate-600">
                      <span className="font-medium">Completed:</span>{' '}
                      {log.completed}
                    </p>
                  )}
                  {log.nextSteps && (
                    <p className="text-sm text-slate-600">
                      <span className="font-medium">Next:</span> {log.nextSteps}
                    </p>
                  )}
                  {log.blockers && (
                    <p className="flex items-start gap-1.5 text-sm text-amber-800">
                      <TriangleAlert
                        className="mt-0.5 size-4 shrink-0"
                        aria-hidden="true"
                      />
                      {log.blockers}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-start gap-1 sm:flex-col sm:items-end">
                  <span className="rounded-full bg-surface px-2 py-0.5 text-xs font-medium text-navy-800 ring-1 ring-border">
                    {formatMinutes(log.minutesSpent)}
                  </span>
                  {log.canEdit && (onEdit || onDelete) && (
                    <div className="flex">
                      {onEdit && (
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label="Edit log"
                          onClick={() => onEdit(log)}
                        >
                          <Pencil className="size-3.5" aria-hidden="true" />
                        </Button>
                      )}
                      {onDelete && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-red-700"
                          aria-label="Delete log"
                          onClick={() => onDelete(log)}
                        >
                          <Trash2 className="size-3.5" aria-hidden="true" />
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
