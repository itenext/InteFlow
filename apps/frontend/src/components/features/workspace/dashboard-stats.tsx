'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlarmClock,
  CalendarClock,
  CircleCheckBig,
  ClipboardCheck,
  Clock,
  FolderKanban,
  ListTodo,
  RotateCcw,
  type LucideIcon,
} from 'lucide-react';
import { formatMinutes, type DashboardSummary } from '@inteflow/shared';
import { Alert } from '@/components/ui/alert';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/services/api-client';
import * as workspaceApi from '@/services/workspace.api';

interface Stat {
  label: string;
  value: string | number;
  href: string;
  icon: LucideIcon;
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
      <div className="h-28 animate-pulse rounded-[var(--radius-card)] bg-panel/60" />
    );
  }

  const t = data.tasks;
  const stats: Stat[] =
    data.role === 'ADMIN'
      ? [
          {
            label: 'To review',
            value: t.inReview,
            href: '/tasks',
            icon: ClipboardCheck,
            tone: t.inReview > 0 ? 'attention' : undefined,
          },
          {
            label: 'Overdue',
            value: t.overdue,
            href: '/tasks',
            icon: AlarmClock,
            tone: t.overdue > 0 ? 'alert' : undefined,
          },
          {
            label: 'Open tasks',
            value: t.open,
            href: '/tasks',
            icon: ListTodo,
          },
          {
            label: 'Done this week',
            value: t.completedThisWeek,
            href: '/tasks',
            icon: CircleCheckBig,
          },
          {
            label: 'Active projects',
            value: data.activeProjects,
            href: '/projects',
            icon: FolderKanban,
          },
          {
            label: 'Logged today',
            value: formatMinutes(data.minutesLoggedToday),
            href: '/work-reports',
            icon: Clock,
          },
        ]
      : [
          {
            label: 'My open tasks',
            value: t.open,
            href: '/my-tasks',
            icon: ListTodo,
          },
          {
            label: 'Due this week',
            value: t.dueThisWeek,
            href: '/my-tasks',
            icon: CalendarClock,
          },
          {
            label: 'Overdue',
            value: t.overdue,
            href: '/my-tasks',
            icon: AlarmClock,
            tone: t.overdue > 0 ? 'alert' : undefined,
          },
          {
            label: 'Changes requested',
            value: t.revisionRequired,
            href: '/my-tasks',
            icon: RotateCcw,
            tone: t.revisionRequired > 0 ? 'attention' : undefined,
          },
          {
            label: 'Waiting for review',
            value: t.inReview,
            href: '/my-tasks',
            icon: ClipboardCheck,
          },
          {
            label: 'Logged today',
            value: formatMinutes(data.minutesLoggedToday),
            href: '/my-work-logs',
            icon: Clock,
          },
        ];

  return (
    <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-card)] border border-border bg-border md:grid-cols-3 xl:grid-cols-6">
      {stats.map((s) => {
        const Icon = s.icon;
        return (
          <li key={s.label} className="bg-panel">
            <Link
              href={s.href}
              className="group flex h-full flex-col gap-2 px-4 py-3.5 transition-colors hover:bg-hover/50"
            >
              <span className="flex items-center justify-between gap-2">
                <span className="truncate text-[13px] text-fg-muted">
                  {s.label}
                </span>
                <Icon
                  className="size-4 shrink-0 text-fg-subtle"
                  aria-hidden="true"
                />
              </span>
              <span className="flex items-center gap-2">
                <span
                  className={cn(
                    'text-2xl font-semibold leading-8 tracking-tight tabular-nums',
                    s.tone === 'alert' ? 'text-red-700' : 'text-fg',
                  )}
                >
                  {s.value}
                </span>
                {s.tone && (
                  <span
                    className={cn(
                      'size-1.5 rounded-full',
                      s.tone === 'alert' ? 'bg-red-500' : 'bg-amber-500',
                    )}
                    aria-hidden="true"
                  />
                )}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
