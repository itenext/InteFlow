'use client';

import { useEffect, useState } from 'react';
import {
  TASK_REVIEW_LABELS,
  type TaskAssignmentHistoryView,
  type TaskReviewView,
} from '@inteflow/shared';
import { Alert } from '@/components/ui/alert';
import { useAuth } from '@/contexts/auth-context';
import { cn } from '@/lib/cn';
import { formatDateTime } from '@/lib/format';
import { errorMessage } from '@/services/api-client';
import * as tasksApi from '@/services/tasks.api';

type Entry =
  | { kind: 'review'; at: string; review: TaskReviewView }
  | { kind: 'assignment'; at: string; item: TaskAssignmentHistoryView };

const REVIEW_DOT: Record<TaskReviewView['type'], string> = {
  SUBMISSION: 'bg-violet-500',
  APPROVE: 'bg-emerald-500',
  REQUEST_CHANGES: 'bg-orange-500',
  REOPEN: 'bg-red-500',
};

/** Review decisions and assignment changes, oldest first. */
export function TaskHistory({
  taskId,
  version,
}: {
  taskId: string;
  version: number;
}) {
  const { user } = useAuth();
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      tasksApi.listReviews(taskId),
      tasksApi.listAssignmentHistory(taskId),
    ])
      .then(([reviews, assignments]) => {
        if (!active) return;
        const all: Entry[] = [
          ...reviews.map((r) => ({
            kind: 'review' as const,
            at: r.createdAt,
            review: r,
          })),
          ...assignments.map((a) => ({
            kind: 'assignment' as const,
            at: a.createdAt,
            item: a,
          })),
        ];
        setEntries(all.sort((a, b) => a.at.localeCompare(b.at)));
      })
      .catch((err) => active && setError(errorMessage(err)));
    return () => {
      active = false;
    };
  }, [taskId, version]);

  if (error) return <Alert tone="error">{error}</Alert>;
  if (!entries)
    return <p className="py-6 text-center text-sm text-slate-500">Loading…</p>;
  if (entries.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-slate-500">No history yet.</p>
    );
  }

  return (
    <ol className="relative space-y-4 border-l border-border pl-5">
      {entries.map((e) => (
        <li
          key={e.kind === 'review' ? e.review.id : e.item.id}
          className="relative"
        >
          <span
            aria-hidden="true"
            className={cn(
              'absolute -left-[25px] top-1.5 size-2.5 rounded-full ring-4 ring-white',
              e.kind === 'review' ? REVIEW_DOT[e.review.type] : 'bg-slate-300',
            )}
          />
          {e.kind === 'review' ? (
            <>
              <p className="text-sm">
                <span className="font-medium text-navy-900">
                  {TASK_REVIEW_LABELS[e.review.type]}
                </span>{' '}
                <span className="text-slate-600">by {e.review.actor.name}</span>
              </p>
              {e.review.note && (
                <p className="mt-1 whitespace-pre-line rounded-lg bg-surface px-3 py-2 text-sm text-slate-700">
                  {e.review.note}
                </p>
              )}
            </>
          ) : (
            <p className="text-sm text-slate-700">
              {e.item.actor.name}{' '}
              {e.item.action === 'ADDED' ? 'assigned' : 'unassigned'}{' '}
              <span className="font-medium text-navy-900">
                {e.item.user.name}
              </span>
            </p>
          )}
          <p className="text-xs text-slate-500">
            {formatDateTime(e.at, user?.timezone)}
          </p>
        </li>
      ))}
    </ol>
  );
}
