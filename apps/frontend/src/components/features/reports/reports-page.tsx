'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Download } from 'lucide-react';
import {
  formatMinutes,
  PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  type PaginationMeta,
  type Priority,
  type ProjectProgressRow,
  type ProjectSummary,
  type PublicUser,
  type ReportsOverview,
  type ReportTaskRow,
  type ReportTaskView,
  type TaskStatus,
  type TrendPoint,
} from '@inteflow/shared';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Field, Input, Select } from '@/components/ui/field';
import {
  PriorityBadge,
  ProjectStatusBadge,
} from '@/components/features/projects/project-badges';
import {
  OverdueBadge,
  ProgressBar,
  TaskStatusBadge,
} from '@/components/features/tasks/task-badges';
import { cn } from '@/lib/cn';
import { formatDateTime, formatDay } from '@/lib/format';
import { errorMessage } from '@/services/api-client';
import * as projectsApi from '@/services/projects.api';
import * as api from '@/services/reports.api';
import * as usersApi from '@/services/users.api';
import {
  BarList,
  ChartFrame,
  DataTable,
  LineChart,
  StackedBarList,
  fmt,
} from './charts';

const STATUSES: TaskStatus[] = [
  'TODO',
  'IN_PROGRESS',
  'IN_REVIEW',
  'REVISION_REQUIRED',
  'ON_HOLD',
  'COMPLETED',
];
const PRIORITIES: Priority[] = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];

/** "15 Dec" from a YYYY-MM-DD date. */
export const shortDay = (date: string) =>
  new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`));

export function CsvButton({
  path,
  params,
  label = 'CSV',
}: {
  path: string;
  params?: object;
  label?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      {error && <span className="text-xs text-red-700">{error}</span>}
      <Button
        size="sm"
        variant="secondary"
        loading={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            await api.downloadCsv(path, params);
          } catch (err) {
            setError(errorMessage(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        {!busy && <Download className="size-3.5" aria-hidden="true" />}
        {label}
      </Button>
    </span>
  );
}

/* ------------------------------------------------------------- charts -- */

export function TaskStatusChart({ data }: { data: ReportsOverview }) {
  const rows = STATUSES.map((s) => ({
    label: TASK_STATUS_LABELS[s],
    value: data.tasks.byStatus[s],
  }));
  return (
    <ChartFrame
      title="Task status"
      description={`${fmt(data.tasks.total)} tasks in active projects, each counted once`}
      chart={<BarList rows={rows} />}
      table={
        <DataTable
          headers={['Status', 'Tasks']}
          rows={rows.map((r) => [r.label, r.value])}
        />
      }
    />
  );
}

export function PriorityChart({ data }: { data: ReportsOverview }) {
  const rows = PRIORITIES.map((p) => ({
    label: PRIORITY_LABELS[p],
    value: data.tasks.byPriority[p],
  }));
  return (
    <ChartFrame
      title="Open tasks by priority"
      description="Tasks not yet completed"
      chart={<BarList rows={rows} />}
      table={
        <DataTable
          headers={['Priority', 'Open tasks']}
          rows={rows.map((r) => [r.label, r.value])}
        />
      }
    />
  );
}

const WORKLOAD_SERIES = [
  { key: 'todo', label: 'To Do' },
  { key: 'inProgress', label: 'In Progress' },
  { key: 'inReview', label: 'In Review' },
  { key: 'revisionRequired', label: 'Revision Required' },
  { key: 'onHold', label: 'On Hold' },
] as const;

export function WorkloadChart({
  data,
  action,
}: {
  data: ReportsOverview['workload'];
  action?: React.ReactNode;
}) {
  return (
    <ChartFrame
      title="Team workload"
      description="Open tasks per Team Member. A shared task counts for each person on it. Counts only, not a performance score."
      action={action}
      chart={
        data.length === 0 ? (
          <p className="py-6 text-center text-sm text-fg-subtle">
            No active Team Members yet.
          </p>
        ) : (
          <StackedBarList
            rows={data.map((w) => ({
              id: w.user.id,
              label: w.user.name,
              values: w,
            }))}
            series={[...WORKLOAD_SERIES]}
          />
        )
      }
      table={
        <DataTable
          headers={[
            'Team Member',
            'Open',
            ...WORKLOAD_SERIES.map((s) => s.label),
            'Overdue',
            'Due in 7 days',
            'Completed (30 days)',
            'Logged (30 days)',
          ]}
          rows={data.map((w) => [
            w.user.name,
            w.open,
            ...WORKLOAD_SERIES.map((s) => w[s.key]),
            w.overdue,
            w.dueSoon,
            w.completed,
            formatMinutes(w.minutesLogged),
          ])}
        />
      }
    />
  );
}

export function TrendChart({
  data,
  action,
}: {
  data: TrendPoint[];
  action?: React.ReactNode;
}) {
  return (
    <ChartFrame
      title="Completion trend"
      description="Tasks created and approved per week (weeks start on Monday)"
      action={action}
      chart={
        <LineChart
          points={data.map((p) => ({
            x: p.weekStart,
            values: [p.created, p.completed],
          }))}
          series={[{ label: 'Created' }, { label: 'Completed' }]}
          xLabel={shortDay}
        />
      }
      table={
        <DataTable
          headers={['Week starting', 'Created', 'Completed']}
          rows={data.map((p) => [
            shortDay(p.weekStart),
            p.created,
            p.completed,
          ])}
        />
      }
    />
  );
}

export function ProjectProgressTable({
  rows,
  action,
}: {
  rows: ProjectProgressRow[];
  action?: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader
        title="Project progress"
        description="Approved tasks out of all tasks in each project"
        action={action}
      />
      {rows.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-fg-subtle">
          No projects yet.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border text-xs text-fg-subtle">
              <tr>
                <th className="px-5 py-2 font-medium">Project</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="w-48 px-3 py-2 font-medium">Completed</th>
                <th className="px-3 py-2 text-right font-medium">Open</th>
                <th className="px-3 py-2 text-right font-medium">In review</th>
                <th className="px-3 py-2 text-right font-medium">Overdue</th>
                <th className="px-3 py-2 text-right font-medium">Milestones</th>
                <th className="px-5 py-2 font-medium">Target</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border [&>tr]:transition-colors [&>tr:hover]:bg-hover/50">
              {rows.map((r) => (
                <tr key={r.project.id}>
                  <td className="px-5 py-2.5">
                    <Link
                      href={`/projects/${r.project.id}`}
                      className="font-medium text-fg hover:text-royal-700"
                    >
                      {r.project.name}
                    </Link>
                    <p className="text-xs text-fg-subtle">
                      {r.project.key} · {r.owner.name}
                    </p>
                  </td>
                  <td className="px-3 py-2.5">
                    <ProjectStatusBadge status={r.project.status} />
                  </td>
                  <td className="px-3 py-2.5">
                    {r.completionPct === null ? (
                      <span className="text-xs text-fg-subtle">No tasks</span>
                    ) : (
                      <div className="flex items-center gap-2">
                        <ProgressBar
                          value={r.completionPct}
                          label={`${r.project.name} completed`}
                          className="flex-1"
                        />
                        <span className="w-20 text-right text-xs tabular-nums text-fg-muted">
                          {r.tasks.completed}/{r.tasks.total} ({r.completionPct}
                          %)
                        </span>
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {r.tasks.open}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {r.tasks.inReview}
                  </td>
                  <td
                    className={cn(
                      'px-3 py-2.5 text-right tabular-nums',
                      r.tasks.overdue > 0 && 'font-medium text-red-700',
                    )}
                  >
                    {r.tasks.overdue}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {r.milestones.completed}/{r.milestones.total}
                  </td>
                  <td className="whitespace-nowrap px-5 py-2.5 text-fg-muted">
                    {formatDay(r.project.targetDate)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

/* -------------------------------------------------------- task report -- */

const VIEWS: { id: ReportTaskView; label: string }[] = [
  { id: 'all', label: 'All tasks' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'pending-review', label: 'Pending review' },
  { id: 'completed', label: 'Completed' },
];

export function TaskReportTable({ rows }: { rows: ReportTaskRow[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-border text-xs text-fg-subtle">
          <tr>
            <th className="px-5 py-2 font-medium">Task</th>
            <th className="px-3 py-2 font-medium">Project</th>
            <th className="px-3 py-2 font-medium">Status</th>
            <th className="px-3 py-2 font-medium">Priority</th>
            <th className="px-3 py-2 font-medium">Assignees</th>
            <th className="px-3 py-2 font-medium">Due</th>
            <th className="px-5 py-2 font-medium">Completed</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border [&>tr]:transition-colors [&>tr:hover]:bg-hover/50">
          {rows.map((t) => (
            <tr key={t.id}>
              <td className="px-5 py-2.5">
                <Link href={`/tasks/${t.id}`} className="group">
                  <span className="font-mono text-xs text-royal-700">
                    {t.ref}
                  </span>
                  <span className="block font-medium text-fg group-hover:text-royal-700">
                    {t.title}
                  </span>
                </Link>
              </td>
              <td className="px-3 py-2.5 text-fg-muted">{t.project.name}</td>
              <td className="px-3 py-2.5">
                <TaskStatusBadge status={t.status} />
              </td>
              <td className="px-3 py-2.5">
                <PriorityBadge priority={t.priority} />
              </td>
              <td className="px-3 py-2.5 text-fg-muted">
                {t.assignees.map((a) => a.name).join(', ') || '—'}
              </td>
              <td className="whitespace-nowrap px-3 py-2.5">
                <span
                  className={t.isOverdue ? 'text-red-700' : 'text-fg-muted'}
                >
                  {formatDay(t.dueDate)}
                </span>
                {t.isOverdue && (
                  <span className="ml-2">
                    <OverdueBadge />
                  </span>
                )}
              </td>
              <td className="whitespace-nowrap px-5 py-2.5 text-fg-muted">
                {t.completedAt ? formatDateTime(t.completedAt) : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TaskReport({
  projects,
  people,
}: {
  projects: ProjectSummary[];
  people: PublicUser[];
}) {
  const [filters, setFilters] = useState<api.TaskReportFilters>({
    view: 'all',
  });
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<ReportTaskRow[] | null>(null);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await api.getTaskReport({ ...filters, page, pageSize: 25 });
      setRows(res.data);
      setMeta(res.meta ?? null);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [filters, page]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  const set = (patch: Partial<api.TaskReportFilters>) => {
    setFilters((f) => ({ ...f, ...patch }));
    setPage(1);
  };

  return (
    <Card>
      <CardHeader
        title="Task report"
        description={
          meta ? `${fmt(meta.total)} tasks match` : 'Tasks with filters'
        }
        action={<CsvButton path="/reports/tasks" params={filters} />}
      />
      <div className="space-y-3 border-b border-border px-5 py-4">
        <div
          role="tablist"
          aria-label="Report"
          className="flex flex-wrap gap-1 text-sm"
        >
          {VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              role="tab"
              aria-selected={filters.view === v.id}
              onClick={() => set({ view: v.id })}
              className={cn(
                'rounded-lg px-3 py-1.5',
                filters.view === v.id
                  ? 'bg-royal-50 font-medium text-royal-700'
                  : 'text-fg-muted hover:bg-hover',
              )}
            >
              {v.label}
            </button>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <Field label="Project">
            {(id) => (
              <Select
                id={id}
                value={filters.projectId ?? ''}
                onChange={(e) =>
                  set({ projectId: e.target.value || undefined })
                }
              >
                <option value="">All active projects</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.archivedAt ? ' (archived)' : ''}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Status">
            {(id) => (
              <Select
                id={id}
                value={filters.status ?? ''}
                onChange={(e) =>
                  set({ status: (e.target.value || undefined) as TaskStatus })
                }
              >
                <option value="">Any</option>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {TASK_STATUS_LABELS[s]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Priority">
            {(id) => (
              <Select
                id={id}
                value={filters.priority ?? ''}
                onChange={(e) =>
                  set({ priority: (e.target.value || undefined) as Priority })
                }
              >
                <option value="">Any</option>
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_LABELS[p]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Assignee">
            {(id) => (
              <Select
                id={id}
                value={filters.assigneeId ?? ''}
                onChange={(e) =>
                  set({ assigneeId: e.target.value || undefined })
                }
              >
                <option value="">Anyone</option>
                {people.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                    {u.isActive ? '' : ' (deactivated)'}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Due from">
            {(id) => (
              <Input
                id={id}
                type="date"
                value={filters.dueFrom ?? ''}
                onChange={(e) => set({ dueFrom: e.target.value || undefined })}
              />
            )}
          </Field>
          <Field label="Due to">
            {(id) => (
              <Input
                id={id}
                type="date"
                value={filters.dueTo ?? ''}
                onChange={(e) => set({ dueTo: e.target.value || undefined })}
              />
            )}
          </Field>
        </div>
      </div>
      {error && (
        <div className="px-5 pt-4">
          <Alert tone="error">{error}</Alert>
        </div>
      )}
      {rows && rows.length === 0 && (
        <p className="px-5 py-8 text-center text-sm text-fg-subtle">
          No tasks match these filters.
        </p>
      )}
      {rows && rows.length > 0 && <TaskReportTable rows={rows} />}
      {meta && meta.totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-border px-5 py-3 text-xs text-fg-muted">
          <span>
            Page {meta.page} of {meta.totalPages}
          </span>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
            >
              Previous
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={page >= meta.totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}

/* --------------------------------------------------- work-log export -- */

function WorkLogExport({
  today,
  projects,
  people,
}: {
  today: string;
  projects: ProjectSummary[];
  people: PublicUser[];
}) {
  const [from, setFrom] = useState(() =>
    new Date(Date.parse(`${today}T00:00:00Z`) - 29 * 86_400_000)
      .toISOString()
      .slice(0, 10),
  );
  const [to, setTo] = useState(today);
  const [userId, setUserId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [total, setTotal] = useState<{
    minutes: number;
    entries: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!from || !to) return;
    api
      .getWorkLogReport({
        from,
        to,
        userId: userId || undefined,
        projectId: projectId || undefined,
      })
      .then((r) => {
        setTotal({ minutes: r.totalMinutes, entries: r.entries });
        setError(null);
      })
      .catch((err) => setError(errorMessage(err)));
  }, [from, to, userId, projectId]);

  return (
    <Card>
      <CardHeader
        title="Work-log report"
        description="Every work-log entry in a period. Day-by-day review lives in Work Reports."
        action={
          <CsvButton
            path="/reports/work-logs"
            params={{
              from,
              to,
              userId: userId || undefined,
              projectId: projectId || undefined,
            }}
          />
        }
      />
      <div className="grid gap-3 px-5 py-4 sm:grid-cols-2 lg:grid-cols-5">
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
        <Field label="Team Member">
          {(id) => (
            <Select
              id={id}
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
            >
              <option value="">Everyone</option>
              {people.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Project">
          {(id) => (
            <Select
              id={id}
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
            >
              <option value="">All projects</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <div className="flex items-end text-sm text-fg-muted">
          {error ? (
            <span className="text-red-700">{error}</span>
          ) : total ? (
            <span>
              <strong className="text-fg">
                {formatMinutes(total.minutes)}
              </strong>{' '}
              in {fmt(total.entries)}{' '}
              {total.entries === 1 ? 'entry' : 'entries'} ·{' '}
              <Link
                href="/work-reports"
                className="text-royal-700 hover:underline"
              >
                Open Work Reports
              </Link>
            </span>
          ) : null}
        </div>
      </div>
    </Card>
  );
}

/* ----------------------------------------------------------- the page -- */

export function ReportsPage() {
  const [data, setData] = useState<ReportsOverview | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [people, setPeople] = useState<PublicUser[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getOverview()
      .then(setData)
      .catch((err) => setError(errorMessage(err)));
    projectsApi
      .listProjects({ sort: 'name', archived: 'include', pageSize: 100 })
      .then((r) => setProjects(r.data))
      .catch(() => setProjects([]));
    usersApi
      .listUsers({ status: 'all', pageSize: 100 })
      .then((r) => setPeople(r.data))
      .catch(() => setPeople([]));
  }, []);

  if (error) return <Alert tone="error">{error}</Alert>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-fg">
          Reports &amp; Analytics
        </h1>
        <p className="mt-1 text-sm text-fg-muted">
          Live numbers from the database. Each task is counted once, however
          many people share it. Every report downloads as CSV.
        </p>
      </div>

      {!data ? (
        <div className="h-64 animate-pulse rounded-[var(--radius-card)] bg-panel/60" />
      ) : (
        <>
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
            {(
              [
                ['Active projects', data.projects.ACTIVE],
                ['Planned', data.projects.PLANNED],
                ['On hold', data.projects.ON_HOLD],
                ['Completed projects', data.projects.COMPLETED],
                ['Tasks', data.tasks.total],
                ['Overdue tasks', data.tasks.overdue],
                ['In review', data.tasks.byStatus.IN_REVIEW],
                ['Completed tasks', data.tasks.byStatus.COMPLETED],
              ] as const
            ).map(([label, value]) => (
              <li
                key={label}
                className="rounded-[var(--radius-card)] border border-border bg-panel p-4 shadow-[var(--shadow-card)]"
              >
                <p
                  className={cn(
                    'text-2xl font-semibold text-fg',
                    label === 'Overdue tasks' && value > 0 && 'text-red-700',
                  )}
                >
                  {fmt(value)}
                </p>
                <p className="mt-1 text-xs text-fg-muted">{label}</p>
              </li>
            ))}
          </ul>

          <div className="grid gap-6 lg:grid-cols-2">
            <TaskStatusChart data={data} />
            <PriorityChart data={data} />
          </div>

          <WorkloadChart
            data={data.workload}
            action={<CsvButton path="/reports/workload" />}
          />

          <TrendChart
            data={data.trend}
            action={<CsvButton path="/reports/trend" />}
          />

          <ProjectProgressTable
            rows={data.projectProgress}
            action={
              <CsvButton
                path="/reports/project-progress"
                params={{ includeArchived: true }}
                label="CSV (with archived)"
              />
            }
          />
        </>
      )}

      <TaskReport projects={projects} people={people} />

      {data && (
        <WorkLogExport today={data.today} projects={projects} people={people} />
      )}

      <p className="text-xs text-fg-subtle">
        The audit history is under{' '}
        <Link href="/settings" className="text-royal-700 hover:underline">
          Settings
        </Link>
        .
      </p>
    </div>
  );
}
