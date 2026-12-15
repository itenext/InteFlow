'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  MY_ACTIVITY_LABELS,
  type MyActivityItem,
  type MyActivityKind,
  type MyTaskView,
  type ReportTaskRow,
} from '@inteflow/shared';
import { Alert } from '@/components/ui/alert';
import { Card } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/field';
import { useAuth } from '@/contexts/auth-context';
import { cn } from '@/lib/cn';
import { formatDateTime, formatDay } from '@/lib/format';
import { errorMessage } from '@/services/api-client';
import * as api from '@/services/reports.api';
import { CsvButton, TaskReportTable } from './reports-page';

const TONE: Record<MyActivityKind, string> = {
  ASSIGNED: 'bg-royal-50 text-royal-700 ring-royal-600/20',
  UNASSIGNED: 'bg-slate-100 text-slate-700 ring-slate-500/20',
  UPDATE: 'bg-slate-100 text-slate-700 ring-slate-500/20',
  SUBMITTED: 'bg-violet-50 text-violet-700 ring-violet-600/20',
  APPROVED: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  CHANGES_REQUESTED: 'bg-orange-50 text-orange-700 ring-orange-600/20',
  REOPENED: 'bg-amber-50 text-amber-800 ring-amber-600/20',
  COMMENT: 'bg-slate-100 text-slate-700 ring-slate-500/20',
  WORK_LOG: 'bg-slate-100 text-slate-700 ring-slate-500/20',
};

type Tab = 'activity' | MyTaskView;
const TABS: { id: Tab; label: string }[] = [
  { id: 'activity', label: 'Activity' },
  { id: 'pending', label: 'Pending work' },
  { id: 'completed', label: 'Completed work' },
];

function shift(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** A Team Member's own history: what they did and what happened to their work. */
export function MyActivity() {
  const { user } = useAuth();
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: user?.timezone ?? undefined,
  }).format(new Date());
  const [tab, setTab] = useState<Tab>('activity');
  const [from, setFrom] = useState(shift(today, -29));
  const [to, setTo] = useState(today);
  const [items, setItems] = useState<MyActivityItem[] | null>(null);
  const [tasks, setTasks] = useState<ReportTaskRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (tab !== 'activity' || !from || !to) return;
    api
      .getMyActivity({ from, to })
      .then((list) => {
        setItems(list);
        setError(null);
      })
      .catch((err) => setError(errorMessage(err)));
  }, [tab, from, to]);

  useEffect(() => {
    if (tab === 'activity') return;
    const timer = setTimeout(() => setTasks(null), 0);
    api
      .getMyTasks(tab)
      .then((list) => {
        setTasks(list);
        setError(null);
      })
      .catch((err) => setError(errorMessage(err)));
    return () => clearTimeout(timer);
  }, [tab]);

  // Group the activity by day, newest first.
  const days = new Map<string, MyActivityItem[]>();
  for (const item of items ?? []) {
    const day = new Intl.DateTimeFormat('en-CA', {
      timeZone: user?.timezone ?? undefined,
    }).format(new Date(item.at));
    days.set(day, [...(days.get(day) ?? []), item]);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-navy-900">My Activity</h1>
        <p className="mt-1 text-sm text-slate-600">
          Your task history, progress updates, reviews, comments and work logs.
          Only you and the Admin can see it.
        </p>
      </div>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3">
          <div
            role="tablist"
            aria-label="My Activity"
            className="flex gap-1 text-sm"
          >
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={cn(
                  'rounded-lg px-3 py-1.5',
                  tab === t.id
                    ? 'bg-royal-50 font-medium text-royal-700'
                    : 'text-slate-600 hover:bg-surface',
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            {tab === 'activity' ? (
              <>
                <CsvButton path="/reports/my-activity" params={{ from, to }} />
                <CsvButton
                  path="/reports/work-logs"
                  params={{ from, to }}
                  label="Work logs CSV"
                />
              </>
            ) : (
              <CsvButton path="/reports/my-tasks" params={{ view: tab }} />
            )}
          </div>
        </div>

        {tab === 'activity' && (
          <div className="grid gap-3 border-b border-border px-5 py-4 sm:grid-cols-4">
            <Field label="From">
              {(id) => (
                <Input
                  id={id}
                  type="date"
                  value={from}
                  max={to}
                  onChange={(e) => setFrom(e.target.value)}
                />
              )}
            </Field>
            <Field label="To">
              {(id) => (
                <Input
                  id={id}
                  type="date"
                  value={to}
                  min={from}
                  onChange={(e) => setTo(e.target.value)}
                />
              )}
            </Field>
          </div>
        )}

        {error && (
          <div className="px-5 pt-4">
            <Alert tone="error">{error}</Alert>
          </div>
        )}

        {tab === 'activity' &&
          (items === null ? (
            <div className="m-5 h-32 animate-pulse rounded-lg bg-surface" />
          ) : items.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-slate-500">
              No activity in this period.
            </p>
          ) : (
            <div className="divide-y divide-border">
              {[...days.entries()].map(([day, list]) => (
                <section key={day} className="px-5 py-4">
                  <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    {formatDay(day)}
                  </h2>
                  <ul className="space-y-3">
                    {list.map((item) => (
                      <li
                        key={`${item.kind}-${item.id}`}
                        className="flex flex-col gap-1 text-sm sm:flex-row sm:gap-3"
                      >
                        <span
                          className={cn(
                            'mt-0.5 inline-flex h-fit w-fit shrink-0 justify-center sm:w-36 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset',
                            TONE[item.kind],
                          )}
                        >
                          {MY_ACTIVITY_LABELS[item.kind]}
                        </span>
                        <div className="min-w-0">
                          <p className="text-navy-900">
                            {item.task ? (
                              <Link
                                href={`/tasks/${item.task.id}`}
                                className="hover:text-royal-700"
                              >
                                <span className="font-mono text-xs text-royal-700">
                                  {item.task.ref}
                                </span>{' '}
                                {item.task.title}
                              </Link>
                            ) : (
                              item.project?.name
                            )}
                          </p>
                          {item.text && (
                            <p className="whitespace-pre-line break-words text-slate-600">
                              {item.text}
                            </p>
                          )}
                          <p className="text-xs text-slate-500">
                            {formatDateTime(item.at, user?.timezone)}
                            {item.actor && ` · by ${item.actor.name}`}
                            {item.task &&
                              item.project &&
                              ` · ${item.project.name}`}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          ))}

        {tab !== 'activity' &&
          (tasks === null ? (
            <div className="m-5 h-32 animate-pulse rounded-lg bg-surface" />
          ) : tasks.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-slate-500">
              {tab === 'pending'
                ? 'You have no open tasks.'
                : 'No completed tasks yet.'}
            </p>
          ) : (
            <TaskReportTable rows={tasks} />
          ))}
      </Card>
    </div>
  );
}
