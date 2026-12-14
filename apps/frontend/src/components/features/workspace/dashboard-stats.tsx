'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { formatMinutes, type DashboardSummary } from '@inteflow/shared';
import { Alert } from '@/components/ui/alert';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/services/api-client';
import * as workspaceApi from '@/services/workspace.api';

interface Stat {
  label: string;
  value: string | number;
  href: string;
  tone?: 'alert' | 'attention';
}

/** Live numbers from the database, for the signed-in user's role. */
export function DashboardStats() {
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    workspaceApi
      .getDashboard()
      .then(setData)
      .catch((err) => setError(errorMessage(err)));
  }, []);

  if (error) return <Alert tone="error">{error}</Alert>;
  if (!data) {
    return (
      <div className="h-28 animate-pulse rounded-[var(--radius-card)] bg-white/60" />
    );
  }

  const t = data.tasks;
  const stats: Stat[] =
    data.role === 'ADMIN'
      ? [
          {
            label: 'Waiting for your review',
            value: t.inReview,
            href: '/tasks',
            tone: t.inReview > 0 ? 'attention' : undefined,
          },
          {
            label: 'Overdue tasks',
            value: t.overdue,
            href: '/tasks',
            tone: t.overdue > 0 ? 'alert' : undefined,
          },
          { label: 'Open tasks', value: t.open, href: '/tasks' },
          {
            label: 'Completed this week',
            value: t.completedThisWeek,
            href: '/tasks',
          },
          {
            label: 'Active projects',
            value: data.activeProjects,
            href: '/projects',
          },
          {
            label: 'Team time logged today',
            value: formatMinutes(data.minutesLoggedToday),
            href: '/work-reports',
          },
        ]
      : [
          { label: 'My open tasks', value: t.open, href: '/my-tasks' },
          { label: 'Due this week', value: t.dueThisWeek, href: '/my-tasks' },
          {
            label: 'Overdue',
            value: t.overdue,
            href: '/my-tasks',
            tone: t.overdue > 0 ? 'alert' : undefined,
          },
          {
            label: 'Changes requested',
            value: t.revisionRequired,
            href: '/my-tasks',
            tone: t.revisionRequired > 0 ? 'attention' : undefined,
          },
          { label: 'Waiting for review', value: t.inReview, href: '/my-tasks' },
          {
            label: 'Logged today',
            value: formatMinutes(data.minutesLoggedToday),
            href: '/my-work-logs',
          },
        ];

  return (
    <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      {stats.map((s) => (
        <li key={s.label}>
          <Link
            href={s.href}
            className={cn(
              'block h-full rounded-[var(--radius-card)] border bg-white p-4 shadow-[var(--shadow-card)] transition hover:border-royal-300',
              s.tone === 'alert'
                ? 'border-red-200'
                : s.tone === 'attention'
                  ? 'border-amber-200'
                  : 'border-border',
            )}
          >
            <p
              className={cn(
                'text-2xl font-semibold tabular-nums',
                s.tone === 'alert'
                  ? 'text-red-700'
                  : s.tone === 'attention'
                    ? 'text-amber-700'
                    : 'text-navy-900',
              )}
            >
              {s.value}
            </p>
            <p className="mt-1 text-xs text-slate-600">{s.label}</p>
          </Link>
        </li>
      ))}
    </ul>
  );
}
