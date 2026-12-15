'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  notificationHref,
  type AnnouncementView,
  type NotificationView,
  type ReportsOverview,
  type ReportTaskRow,
} from '@inteflow/shared';
import { Alert } from '@/components/ui/alert';
import { Card, CardHeader } from '@/components/ui/card';
import {
  OverdueBadge,
  TaskStatusBadge,
} from '@/components/features/tasks/task-badges';
import { NotificationItem } from '@/components/features/collaboration/notification-item';
import { useAuth } from '@/contexts/auth-context';
import { formatDateTime, formatDay } from '@/lib/format';
import { errorMessage } from '@/services/api-client';
import * as collaborationApi from '@/services/collaboration.api';
import * as api from '@/services/reports.api';
import { TaskStatusChart, TrendChart, WorkloadChart } from './reports-page';

function TaskRows({
  tasks,
  empty,
  showAssignees = true,
  when,
}: {
  tasks: ReportTaskRow[];
  empty: string;
  showAssignees?: boolean;
  when: (t: ReportTaskRow) => React.ReactNode;
}) {
  if (tasks.length === 0) {
    return (
      <p className="px-5 py-6 text-center text-sm text-slate-500">{empty}</p>
    );
  }
  return (
    <ul className="divide-y divide-border">
      {tasks.map((t) => (
        <li key={t.id}>
          <Link
            href={`/tasks/${t.id}`}
            className="flex items-start justify-between gap-3 px-5 py-3 hover:bg-surface"
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-navy-900">
                <span className="mr-2 font-mono text-xs text-royal-700">
                  {t.ref}
                </span>
                {t.title}
              </p>
              <p className="truncate text-xs text-slate-500">
                {t.project.name}
                {showAssignees &&
                  ` · ${t.assignees.map((a) => a.name).join(', ') || 'Unassigned'}`}
              </p>
            </div>
            <div className="shrink-0 text-right text-xs text-slate-600">
              {when(t)}
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function dueLabel(t: ReportTaskRow, today: string) {
  if (t.isOverdue) return <OverdueBadge />;
  if (t.dueDate === today)
    return <span className="font-medium text-amber-700">Due today</span>;
  return <span>Due {formatDay(t.dueDate)}</span>;
}

/** The Admin dashboard: what needs attention, then the charts. */
export function AdminOverview() {
  const { user } = useAuth();
  const [data, setData] = useState<ReportsOverview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getOverview()
      .then(setData)
      .catch((err) => setError(errorMessage(err)));
  }, []);

  if (error) return <Alert tone="error">{error}</Alert>;
  if (!data) {
    return (
      <div className="h-64 animate-pulse rounded-[var(--radius-card)] bg-white/60" />
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Waiting for your review"
            description="Oldest submission first"
            action={
              <Link
                href="/reports"
                className="text-xs text-royal-700 hover:underline"
              >
                All reports
              </Link>
            }
          />
          <TaskRows
            tasks={data.awaitingReview}
            empty="Nothing is waiting for review."
            when={(t) =>
              t.submittedAt
                ? `Submitted ${formatDateTime(t.submittedAt, user?.timezone)}`
                : null
            }
          />
        </Card>
        <Card>
          <CardHeader
            title="Upcoming deadlines"
            description="Open tasks due in the next 7 days"
          />
          <TaskRows
            tasks={data.upcoming}
            empty="No open tasks are due in the next 7 days."
            when={(t) => dueLabel(t, data.today)}
          />
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <TaskStatusChart data={data} />
        <WorkloadChart data={data.workload} />
      </div>

      <TrendChart data={data.trend} />

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader
            title="Recent activity"
            description="Across all projects"
          />
          {data.recentActivity.length === 0 ? (
            <p className="px-5 py-6 text-center text-sm text-slate-500">
              No activity yet.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {data.recentActivity.slice(0, 8).map((a) => (
                <li key={a.id} className="px-5 py-2.5 text-sm">
                  <p className="text-slate-700">
                    <span className="font-medium text-navy-900">
                      {a.actor?.name ?? 'System'}
                    </span>{' '}
                    {a.summary}
                    {a.project && (
                      <>
                        {' in '}
                        <Link
                          href={`/projects/${a.project.id}`}
                          className="text-royal-700 hover:underline"
                        >
                          {a.project.name}
                        </Link>
                      </>
                    )}
                  </p>
                  <p className="text-xs text-slate-500">
                    {formatDateTime(a.createdAt, user?.timezone)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader
            title="Recent announcements"
            action={
              <Link
                href="/communication?tab=announcements"
                className="text-xs text-royal-700 hover:underline"
              >
                Manage
              </Link>
            }
          />
          {data.recentAnnouncements.length === 0 ? (
            <p className="px-5 py-6 text-center text-sm text-slate-500">
              No announcements published yet.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {data.recentAnnouncements.map((a) => (
                <li key={a.id} className="px-5 py-2.5">
                  <p className="text-sm font-medium text-navy-900">{a.title}</p>
                  <p className="text-xs text-slate-500">
                    {formatDateTime(a.publishedAt, user?.timezone)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

/** A Team Member's dashboard: what is due, what was announced, what is new. */
export function MemberOverview() {
  const { user } = useAuth();
  const router = useRouter();
  const [tasks, setTasks] = useState<ReportTaskRow[] | null>(null);
  const [announcements, setAnnouncements] = useState<AnnouncementView[] | null>(
    null,
  );
  const [notifications, setNotifications] = useState<NotificationView[] | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: user?.timezone ?? undefined,
  }).format(new Date());

  useEffect(() => {
    api
      .getMyTasks('pending')
      .then(setTasks)
      .catch((err) => setError(errorMessage(err)));
    collaborationApi
      .listAnnouncements()
      .then((list) => setAnnouncements(list.slice(0, 4)))
      .catch(() => setAnnouncements([]));
    collaborationApi
      .listNotifications({ pageSize: 5 })
      .then((r) => setNotifications(r.data))
      .catch(() => setNotifications([]));
  }, []);

  if (error) return <Alert tone="error">{error}</Alert>;

  const weekAhead = new Date(Date.parse(`${today}T00:00:00Z`) + 7 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const dueSoon = (tasks ?? []).filter(
    (t) => t.dueDate && t.dueDate <= weekAhead,
  );

  return (
    <div className="grid gap-6 lg:grid-cols-5">
      <Card className="lg:col-span-3">
        <CardHeader
          title="Due soon"
          description="Your open tasks that are overdue or due in the next 7 days"
          action={
            <Link
              href="/my-tasks"
              className="text-xs text-royal-700 hover:underline"
            >
              My Tasks
            </Link>
          }
        />
        {tasks === null ? (
          <div className="m-5 h-24 animate-pulse rounded-lg bg-surface" />
        ) : (
          <TaskRows
            tasks={dueSoon}
            showAssignees={false}
            empty="Nothing of yours is due in the next 7 days."
            when={(t) => (
              <span className="flex flex-col items-end gap-1">
                <TaskStatusBadge status={t.status} />
                {dueLabel(t, today)}
              </span>
            )}
          />
        )}
      </Card>
      <div className="space-y-6 lg:col-span-2">
        <Card>
          <CardHeader
            title="Announcements"
            action={
              <Link
                href="/announcements"
                className="text-xs text-royal-700 hover:underline"
              >
                All
              </Link>
            }
          />
          {announcements && announcements.length === 0 && (
            <p className="px-5 py-6 text-center text-sm text-slate-500">
              No announcements yet.
            </p>
          )}
          <ul className="divide-y divide-border">
            {(announcements ?? []).map((a) => (
              <li key={a.id} className="px-5 py-2.5">
                <p className="text-sm font-medium text-navy-900">
                  {!a.read && (
                    <span
                      className="mr-1.5 inline-block size-2 rounded-full bg-royal-600"
                      aria-label="Unread"
                    />
                  )}
                  {a.title}
                </p>
                <p className="text-xs text-slate-500">
                  {formatDateTime(a.publishedAt, user?.timezone)}
                </p>
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <CardHeader
            title="Recent notifications"
            action={
              <Link
                href="/notifications"
                className="text-xs text-royal-700 hover:underline"
              >
                All
              </Link>
            }
          />
          {notifications && notifications.length === 0 && (
            <p className="px-5 py-6 text-center text-sm text-slate-500">
              No notifications yet.
            </p>
          )}
          <ul className="divide-y divide-border">
            {(notifications ?? []).map((n) => (
              <li key={n.id}>
                <NotificationItem
                  notification={n}
                  timezone={user?.timezone}
                  onOpen={(item) => {
                    if (!item.readAt) {
                      void collaborationApi
                        .markNotificationRead(item.id)
                        .catch(() => undefined);
                    }
                    router.push(notificationHref(item, 'MEMBER'));
                  }}
                />
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
