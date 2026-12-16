'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Columns3, List, ListChecks, Plus, Search } from 'lucide-react';
import {
  PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  type DirectoryUser,
  type LabelView,
  type PaginationMeta,
  type Priority,
  type TaskStatus,
  type TaskSummary,
} from '@inteflow/shared';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/field';
import { useAuth } from '@/contexts/auth-context';
import { formatDay } from '@/lib/format';
import { apiRequest, errorMessage } from '@/services/api-client';
import * as tasksApi from '@/services/tasks.api';
import { PriorityBadge } from '../projects/project-badges';
import { TaskBoard } from './task-board';
import {
  AssigneeProgressList,
  OverdueBadge,
  TaskStatusBadge,
} from './task-badges';
import { EmptyState } from '@/components/ui/empty-state';
import { TaskMarkers } from './task-extras';

const STATUSES: TaskStatus[] = [
  'TODO',
  'IN_PROGRESS',
  'IN_REVIEW',
  'REVISION_REQUIRED',
  'ON_HOLD',
  'COMPLETED',
];
const PRIORITIES: Priority[] = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];
type StatusFilter = TaskStatus | 'open' | 'all';

/**
 * Task table with filters. Used on the Tasks page and inside a project
 * (`projectId` set: the project filter and column are hidden).
 */
export function TasksList({
  projectId,
  canCreate = false,
  initialStatus = 'open',
  mine = false,
}: {
  projectId?: string;
  canCreate?: boolean;
  initialStatus?: StatusFilter;
  /** Only tasks assigned to the signed-in user (My Tasks). */
  mine?: boolean;
}) {
  const { user } = useAuth();
  const router = useRouter();
  const isAdmin = user?.role === 'ADMIN';
  const [tasks, setTasks] = useState<TaskSummary[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [people, setPeople] = useState<DirectoryUser[]>([]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<StatusFilter>(initialStatus);
  const [priority, setPriority] = useState<Priority | ''>('');
  const [assigneeId, setAssigneeId] = useState(mine ? 'me' : '');
  const [overdue, setOverdue] = useState(false);
  const [labels, setLabels] = useState<LabelView[]>([]);
  const [labelId, setLabelId] = useState('');
  const [sort, setSort] = useState<tasksApi.TaskSort>('due');
  const [page, setPage] = useState(1);
  const [view, setView] = useState<'list' | 'board'>('list');
  const [loading, setLoading] = useState(true);
  const board = view === 'board';
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<DirectoryUser[]>('/users/directory')
      .then((list) => setPeople(list.filter((p) => p.role === 'MEMBER')))
      .catch(() => setPeople([]));
  }, []);

  // Labels belong to a project: the filter shows inside a project.
  useEffect(() => {
    if (!projectId) return;
    let active = true;
    tasksApi
      .listLabels(projectId)
      .then((list) => active && setLabels(list))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [projectId]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await tasksApi.listTasks({
        search,
        projectId,
        labelId: labelId || undefined,
        status: status === 'open' || status === 'all' ? '' : status,
        scope: status === 'open' ? 'open' : 'all',
        priority,
        assigneeId: assigneeId || undefined,
        overdue: overdue ? 'true' : '',
        sort,
        // The board shows everything that matches on one screen.
        page: board ? 1 : page,
        pageSize: board ? 100 : 20,
      });
      setTasks(result.data);
      setMeta(result.meta ?? null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [
    search,
    projectId,
    labelId,
    status,
    priority,
    assigneeId,
    overdue,
    sort,
    page,
    board,
  ]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), search ? 250 : 0);
    return () => clearTimeout(timer);
  }, [load, search]);

  const filter =
    <T,>(setter: (v: T) => void) =>
    (value: T) => {
      setter(value);
      setPage(1);
    };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-64 flex-1 basis-full xl:basis-auto">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-subtle"
            aria-hidden="true"
          />
          <Input
            type="search"
            aria-label="Search tasks"
            placeholder="Search by title or ID (WEB-12)"
            className="pl-9"
            value={search}
            onChange={(e) => filter(setSearch)(e.target.value)}
          />
        </div>
        <div className="grid w-full grid-cols-2 gap-3 sm:grid-cols-4 lg:flex lg:w-auto">
          <Select
            aria-label="Status"
            className="lg:w-40"
            value={status}
            onChange={(e) => filter(setStatus)(e.target.value as StatusFilter)}
          >
            <option value="open">Open tasks</option>
            <option value="all">All statuses</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {TASK_STATUS_LABELS[s]}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Priority"
            className="lg:w-36"
            value={priority}
            onChange={(e) =>
              filter(setPriority)(e.target.value as Priority | '')
            }
          >
            <option value="">All priorities</option>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {PRIORITY_LABELS[p]}
              </option>
            ))}
          </Select>
          {!mine && (
            <Select
              aria-label="Assignee"
              className="lg:w-44"
              value={assigneeId}
              onChange={(e) => filter(setAssigneeId)(e.target.value)}
            >
              <option value="">Everyone</option>
              {!isAdmin && <option value="me">Assigned to me</option>}
              {isAdmin &&
                people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </Select>
          )}
          {labels.length > 0 && (
            <Select
              aria-label="Label"
              className="lg:w-36"
              value={labelId}
              onChange={(e) => filter(setLabelId)(e.target.value)}
            >
              <option value="">All labels</option>
              {labels.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </Select>
          )}
          <Select
            aria-label="Sort by"
            className="lg:w-40"
            value={sort}
            onChange={(e) =>
              filter(setSort)(e.target.value as tasksApi.TaskSort)
            }
          >
            <option value="due">Due date</option>
            <option value="priority">Priority</option>
            <option value="updated">Recently updated</option>
            <option value="created">Newest</option>
          </Select>
        </div>
        <label className="flex items-center gap-2 whitespace-nowrap text-sm text-fg-muted">
          <input
            type="checkbox"
            className="size-4 accent-royal-600"
            checked={overdue}
            onChange={(e) => filter(setOverdue)(e.target.checked)}
          />
          Overdue only
        </label>
        <div
          role="group"
          aria-label="View"
          className="flex rounded-lg border border-border bg-panel p-0.5 text-sm"
        >
          {(
            [
              ['list', 'List', List],
              ['board', 'Board', Columns3],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              aria-pressed={view === id}
              onClick={() => setView(id)}
              className={
                view === id
                  ? 'inline-flex items-center gap-1.5 rounded-md bg-royal-50 px-2.5 py-1 font-medium text-royal-700'
                  : 'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-fg-muted hover:bg-hover'
              }
            >
              <Icon className="size-4" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
        {canCreate && (
          <Link
            href={`/tasks/new${projectId ? `?projectId=${projectId}` : ''}`}
            className="ml-auto inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md bg-primary h-8 px-3 text-sm font-medium text-white hover:bg-primary-hover"
          >
            <Plus className="size-4" aria-hidden="true" />
            New task
          </Link>
        )}
      </div>

      {error && <Alert tone="error">{error}</Alert>}

      {board && (
        <>
          <p className="text-xs text-fg-subtle">
            The board groups tasks by status. To move a task, open it and use
            its workflow buttons (start, submit for review, review).
            {meta &&
              meta.total > tasks.length &&
              ` Showing the first ${tasks.length} of ${meta.total}; narrow the filters to see the rest.`}
          </p>
          <TaskBoard
            tasks={tasks}
            showProject={!projectId}
            includeCompleted={status !== 'open'}
          />
        </>
      )}

      <Card className={board ? 'hidden' : 'overflow-hidden'}>
        <div className="hidden overflow-x-auto lg:block">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border text-xs font-medium text-fg-subtle">
              <tr>
                <th className="px-4 py-3 font-medium">Task</th>
                {!projectId && (
                  <th className="px-4 py-3 font-medium">Project</th>
                )}
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Assignees</th>
                <th className="px-4 py-3 font-medium">Due</th>
                <th className="w-56 px-4 py-3 font-medium">
                  Progress by person
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border [&>tr]:transition-colors [&>tr:hover]:bg-hover/50">
              {tasks.map((task) => (
                <tr
                  key={task.id}
                  className="cursor-pointer hover:bg-hover"
                  onClick={() => router.push(`/tasks/${task.id}`)}
                >
                  <td className="min-w-56 px-4 py-3">
                    <Link
                      href={`/tasks/${task.id}`}
                      className="block focus-visible:outline-2 focus-visible:outline-royal-500"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <span className="whitespace-nowrap font-mono text-xs text-royal-700">
                        {task.ref}
                      </span>
                      <span className="block font-medium text-fg">
                        {task.title}
                      </span>
                      <TaskMarkers task={task} />
                    </Link>
                  </td>
                  {!projectId && (
                    <td className="px-4 py-3 text-fg-muted">
                      {task.project.name}
                    </td>
                  )}
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      <TaskStatusBadge status={task.status} />
                      {task.priority === 'CRITICAL' ||
                      task.priority === 'HIGH' ? (
                        <PriorityBadge priority={task.priority} />
                      ) : null}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-fg-muted">
                    {task.assignees.length === 0 ? (
                      <span className="text-fg-subtle">Unassigned</span>
                    ) : (
                      task.assignees.map((a) => a.name).join(', ')
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <span
                      className={
                        task.isOverdue
                          ? 'font-medium text-red-700'
                          : 'text-fg-muted'
                      }
                    >
                      {formatDay(task.dueDate)}
                    </span>
                    {task.isOverdue && (
                      <span className="ml-2">
                        <OverdueBadge />
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <AssigneeProgressList assignees={task.assignees} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <ul className="divide-y divide-border lg:hidden">
          {tasks.map((task) => (
            <li key={task.id}>
              <Link
                href={`/tasks/${task.id}`}
                className="block space-y-2 px-4 py-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-mono text-xs text-royal-700">
                      {task.ref}
                    </p>
                    <p className="font-medium text-fg">{task.title}</p>
                    <TaskMarkers task={task} />
                  </div>
                  <TaskStatusBadge status={task.status} />
                </div>
                <p className="text-xs text-fg-subtle">
                  {!projectId && `${task.project.name} · `}
                  {task.assignees.map((a) => a.name).join(', ') || 'Unassigned'}
                </p>
                <div className="text-xs">
                  <span
                    className={
                      task.isOverdue
                        ? 'font-medium text-red-700'
                        : 'text-fg-muted'
                    }
                  >
                    Due {formatDay(task.dueDate)}
                    {task.isOverdue && ' · Overdue'}
                  </span>
                </div>
                <AssigneeProgressList assignees={task.assignees} />
              </Link>
            </li>
          ))}
        </ul>

        {!loading && tasks.length === 0 && (
          <EmptyState
            icon={ListChecks}
            title={
              status === 'open' &&
              !search &&
              !priority &&
              !assigneeId &&
              !overdue
                ? 'No open tasks'
                : 'No tasks match these filters'
            }
            description="Tasks appear here as soon as they are created."
          />
        )}
        {loading && tasks.length === 0 && (
          <p className="px-5 py-10 text-center text-sm text-fg-subtle">
            Loading…
          </p>
        )}

        {meta && meta.totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-border px-4 py-3 text-sm">
            <span className="text-fg-subtle">
              Page {meta.page} of {meta.totalPages} · {meta.total} tasks
            </span>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= meta.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
