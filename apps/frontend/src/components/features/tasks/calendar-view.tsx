'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Flag } from 'lucide-react';
import { todayInTimezone, type CalendarItem } from '@inteflow/shared';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useAuth } from '@/contexts/auth-context';
import { cn } from '@/lib/cn';
import { formatDay } from '@/lib/format';
import { errorMessage } from '@/services/api-client';
import * as tasksApi from '@/services/tasks.api';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** "YYYY-MM-DD" for a UTC date. Calendar days have no timezone. */
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** The 6-week grid (Monday first) that shows the given month. */
function monthGrid(year: number, month: number): Date[] {
  const first = new Date(Date.UTC(year, month, 1));
  const offset = (first.getUTCDay() + 6) % 7;
  const start = new Date(Date.UTC(year, month, 1 - offset));
  return Array.from(
    { length: 42 },
    (_, i) =>
      new Date(
        Date.UTC(
          start.getUTCFullYear(),
          start.getUTCMonth(),
          start.getUTCDate() + i,
        ),
      ),
  );
}

/** Task due dates and milestones of the projects you can see. */
export function CalendarView() {
  const { user } = useAuth();
  const today = todayInTimezone(user?.timezone);
  const [cursor, setCursor] = useState(() => ({
    year: Number(today.slice(0, 4)),
    month: Number(today.slice(5, 7)) - 1,
  }));
  const [items, setItems] = useState<CalendarItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const days = useMemo(() => monthGrid(cursor.year, cursor.month), [cursor]);
  const from = iso(days[0]!);
  const to = iso(days[days.length - 1]!);

  useEffect(() => {
    let active = true;
    tasksApi
      .calendar(from, to)
      .then((list) => {
        if (!active) return;
        setItems(list);
        setError(null);
      })
      .catch((err) => active && setError(errorMessage(err)));
    return () => {
      active = false;
    };
  }, [from, to]);

  const byDay = useMemo(() => {
    const map = new Map<string, CalendarItem[]>();
    for (const item of items ?? []) {
      map.set(item.date, [...(map.get(item.date) ?? []), item]);
    }
    return map;
  }, [items]);

  const monthLabel = new Intl.DateTimeFormat('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(cursor.year, cursor.month, 1)));

  const move = (delta: number) =>
    setCursor(({ year, month }) => {
      const d = new Date(Date.UTC(year, month + delta, 1));
      return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
    });

  const inMonth = (d: Date) => d.getUTCMonth() === cursor.month;
  const monthItems = (items ?? []).filter((i) =>
    i.date.startsWith(
      `${cursor.year}-${String(cursor.month + 1).padStart(2, '0')}`,
    ),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-navy-900 sm:text-2xl">
            Calendar
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Task due dates and milestones of active projects.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            aria-label="Previous month"
            onClick={() => move(-1)}
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
          </Button>
          <span
            className="w-36 text-center text-sm font-semibold text-navy-900"
            aria-live="polite"
          >
            {monthLabel}
          </span>
          <Button
            variant="secondary"
            size="sm"
            aria-label="Next month"
            onClick={() => move(1)}
          >
            <ChevronRight className="size-4" aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              setCursor({
                year: Number(today.slice(0, 4)),
                month: Number(today.slice(5, 7)) - 1,
              })
            }
          >
            Today
          </Button>
        </div>
      </div>

      {error && <Alert tone="error">{error}</Alert>}

      {/* Month grid (tablet and up) */}
      <Card className="hidden overflow-hidden md:block">
        <div className="grid grid-cols-7 border-b border-border bg-surface text-center text-xs font-medium uppercase tracking-wide text-slate-500">
          {WEEKDAYS.map((d) => (
            <div key={d} className="py-2">
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {days.map((d) => {
            const key = iso(d);
            const list = byDay.get(key) ?? [];
            return (
              <div
                key={key}
                className={cn(
                  'min-h-28 border-b border-r border-border p-1.5 [&:nth-child(7n)]:border-r-0',
                  !inMonth(d) && 'bg-surface/60',
                )}
              >
                <p
                  className={cn(
                    'mb-1 flex size-6 items-center justify-center rounded-full text-xs',
                    key === today
                      ? 'bg-royal-600 font-semibold text-white'
                      : inMonth(d)
                        ? 'text-slate-700'
                        : 'text-slate-400',
                  )}
                >
                  {d.getUTCDate()}
                </p>
                <ul className="space-y-1">
                  {list.slice(0, 4).map((item) => (
                    <li key={`${item.kind}-${item.id}`}>
                      <ItemChip item={item} />
                    </li>
                  ))}
                  {list.length > 4 && (
                    <li className="px-1 text-[11px] text-slate-500">
                      +{list.length - 4} more
                    </li>
                  )}
                </ul>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Agenda (phones) */}
      <Card className="md:hidden">
        {items !== null && monthItems.length === 0 && (
          <p className="px-5 py-10 text-center text-sm text-slate-500">
            Nothing due this month.
          </p>
        )}
        <ul className="divide-y divide-border">
          {monthItems.map((item) => (
            <li key={`${item.kind}-${item.id}`} className="space-y-1 px-4 py-3">
              <p className="text-xs text-slate-500">{formatDay(item.date)}</p>
              <ItemChip item={item} />
            </li>
          ))}
        </ul>
      </Card>
      {items === null && !error && (
        <p className="text-center text-sm text-slate-500">Loading…</p>
      )}
    </div>
  );
}

function ItemChip({ item }: { item: CalendarItem }) {
  const done = item.status === 'COMPLETED';
  const tone = item.isOverdue
    ? 'bg-red-50 text-red-800 ring-red-600/20'
    : done
      ? 'bg-emerald-50 text-emerald-800 ring-emerald-600/20'
      : item.kind === 'milestone'
        ? 'bg-amber-50 text-amber-900 ring-amber-600/20'
        : 'bg-royal-50 text-royal-800 ring-royal-600/20';
  const label = (
    <>
      {item.kind === 'milestone' ? (
        <Flag className="size-3 shrink-0" aria-hidden="true" />
      ) : (
        <span className="shrink-0 whitespace-nowrap font-mono text-[10px] opacity-75">
          {item.ref}
        </span>
      )}
      <span className={cn('truncate', done && 'line-through')}>
        {item.title}
      </span>
    </>
  );
  const className = cn(
    'flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] ring-1 ring-inset',
    tone,
  );
  const title = `${item.project.name}: ${item.title}${item.isOverdue ? ' (overdue)' : ''}`;
  return item.kind === 'task' ? (
    <Link
      href={`/tasks/${item.id}`}
      className={cn(className, 'hover:brightness-95')}
      title={title}
    >
      {label}
    </Link>
  ) : (
    <Link
      href={`/projects/${item.project.id}`}
      className={className}
      title={title}
    >
      {label}
    </Link>
  );
}
