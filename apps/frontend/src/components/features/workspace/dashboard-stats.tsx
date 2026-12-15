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

type Accent = 'royal' | 'amber' | 'red' | 'emerald' | 'violet' | 'sky';

interface Stat {
  label: string;
  value: string | number;
  href: string;
  icon: LucideIcon;
  accent: Accent;
  tone?: 'alert' | 'attention';
}

const ACCENTS: Record<Accent, string> = {
  royal: 'bg-royal-50 text-royal-700',
  amber: 'bg-amber-50 text-amber-700',
  red: 'bg-red-50 text-red-700',
  emerald: 'bg-emerald-50 text-emerald-700',
  violet: 'bg-violet-50 text-violet-700',
  sky: 'bg-sky-50 text-sky-700',
};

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
            label: 'Waiting for your review',
            value: t.inReview,
            href: '/tasks',
            icon: ClipboardCheck,
            accent: 'amber',
            tone: t.inReview > 0 ? 'attention' : undefined,
          },
          {
            label: 'Overdue tasks',
            value: t.overdue,
            href: '/tasks',
            icon: AlarmClock,
            accent: 'red',
            tone: t.overdue > 0 ? 'alert' : undefined,
          },
          {
            label: 'Open tasks',
            value: t.open,
            href: '/tasks',
            icon: ListTodo,
            accent: 'royal',
          },
          {
            label: 'Completed this week',
            value: t.completedThisWeek,
            href: '/tasks',
            icon: CircleCheckBig,
            accent: 'emerald',
          },
          {
            label: 'Active projects',
            value: data.activeProjects,
            href: '/projects',
            icon: FolderKanban,
            accent: 'violet',
          },
          {
            label: 'Team time logged today',
            value: formatMinutes(data.minutesLoggedToday),
            href: '/work-reports',
            icon: Clock,
            accent: 'sky',
          },
        ]
      : [
          {
            label: 'My open tasks',
            value: t.open,
            href: '/my-tasks',
            icon: ListTodo,
            accent: 'royal',
          },
          {
            label: 'Due this week',
            value: t.dueThisWeek,
            href: '/my-tasks',
            icon: CalendarClock,
            accent: 'violet',
          },
          {
            label: 'Overdue',
            value: t.overdue,
            href: '/my-tasks',
            icon: AlarmClock,
            accent: 'red',
            tone: t.overdue > 0 ? 'alert' : undefined,
          },
          {
            label: 'Changes requested',
            value: t.revisionRequired,
            href: '/my-tasks',
            icon: RotateCcw,
            accent: 'amber',
            tone: t.revisionRequired > 0 ? 'attention' : undefined,
          },
          {
            label: 'Waiting for review',
            value: t.inReview,
            href: '/my-tasks',
            icon: ClipboardCheck,
            accent: 'emerald',
          },
          {
            label: 'Logged today',
            value: formatMinutes(data.minutesLoggedToday),
            href: '/my-work-logs',
            icon: Clock,
            accent: 'sky',
          },
        ];

  return (
    <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      {stats.map((s) => {
        const Icon = s.icon;
        return (
          <li key={s.label}>
            <Link
              href={s.href}
              className={cn(
                'group flex h-full flex-col gap-3 rounded-[var(--radius-card)] border bg-panel p-4 shadow-[var(--shadow-card)] transition-colors hover:border-royal-300 hover:bg-hover/40',
                s.tone === 'alert'
                  ? 'border-red-200'
                  : s.tone === 'attention'
                    ? 'border-amber-200'
                    : 'border-border',
              )}
            >
              <span
                className={cn(
                  'flex size-8 items-center justify-center rounded-md',
                  ACCENTS[s.accent],
                )}
              >
                <Icon className="size-4" aria-hidden="true" />
              </span>
              <span>
                <span
                  className={cn(
                    'block text-2xl font-semibold leading-none tabular-nums',
                    s.tone === 'alert'
                      ? 'text-red-700'
                      : s.tone === 'attention'
                        ? 'text-amber-700'
                        : 'text-fg',
                  )}
                >
                  {s.value}
                </span>
                <span className="mt-1.5 block text-xs text-fg-muted">
                  {s.label}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
