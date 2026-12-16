'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, UserCog } from 'lucide-react';
import type {
  ProjectMemberView,
  TaskDetail,
  TaskReviewView,
} from '@inteflow/shared';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { useAuth } from '@/contexts/auth-context';
import { cn } from '@/lib/cn';
import { formatDate, formatDay, avatarTone, initials } from '@/lib/format';
import { ApiRequestError, errorMessage } from '@/services/api-client';
import * as projectsApi from '@/services/projects.api';
import * as tasksApi from '@/services/tasks.api';
import { PriorityBadge } from '../projects/project-badges';
import { OverdueBadge, ProgressBar, TaskStatusBadge } from './task-badges';
import { TaskActions } from './task-actions';
import { FilesPanel } from '../collaboration/attachments';
import { TaskComments } from './task-comments';
import { TaskHistory } from './task-history';
import { TaskUpdates } from './task-updates';
import {
  ChecklistCard,
  DependenciesCard,
  LabelChip,
  LabelsCard,
  RepeatBadge,
  WatchButton,
} from './task-extras';

const TABS = [
  { id: 'updates', label: 'Progress updates' },
  { id: 'comments', label: 'Comments' },
  { id: 'files', label: 'Files' },
  { id: 'history', label: 'Review history' },
] as const;
type Tab = (typeof TABS)[number]['id'];

export function TaskDetailView() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const [task, setTask] = useState<TaskDetail | null>(null);
  const [reviews, setReviews] = useState<TaskReviewView[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [tab, setTab] = useState<Tab>('updates');
  const [version, setVersion] = useState(0);

  const load = useCallback(async () => {
    try {
      const [t, r] = await Promise.all([
        tasksApi.getTask(id),
        tasksApi.listReviews(id),
      ]);
      setTask(t);
      setReviews(r);
      setError(null);
    } catch (err) {
      if (err instanceof ApiRequestError && err.statusCode === 404) {
        setNotFound(true);
      } else {
        setError(errorMessage(err));
      }
    }
  }, [id]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load, version]);

  const changed = useCallback((next?: TaskDetail) => {
    if (next) setTask(next);
    setVersion((v) => v + 1);
  }, []);

  if (notFound) {
    return (
      <div className="flex flex-col items-center gap-3 py-16 text-center">
        <h1 className="text-lg font-semibold text-fg">Task not found</h1>
        <p className="text-sm text-fg-subtle">
          It does not exist, or you are not a member of its project.
        </p>
        <Link href="/projects" className="text-sm font-medium text-royal-700">
          Back to projects
        </Link>
      </div>
    );
  }
  if (error) return <Alert tone="error">{error}</Alert>;
  if (!task) {
    return <p className="py-10 text-center text-sm text-fg-subtle">Loading…</p>;
  }

  const latest = [...reviews].reverse();
  const submission = latest.find((r) => r.type === 'SUBMISSION');
  const feedback = latest.find(
    (r) => r.type === 'REQUEST_CHANGES' || r.type === 'REOPEN',
  );
  const isAdmin = user?.role === 'ADMIN';

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={`/projects/${task.project.id}`}
          className="inline-flex items-center gap-1 text-sm text-fg-subtle hover:text-fg"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {task.project.name}
        </Link>
        <p className="mt-2 font-mono text-xs font-medium text-royal-700">
          {task.ref}
        </p>
        <h1 className="mt-0.5 text-2xl font-semibold tracking-tight text-fg">
          {task.title}
        </h1>
        <div className="mt-2 flex flex-wrap gap-2">
          <TaskStatusBadge status={task.status} />
          <PriorityBadge priority={task.priority} />
          {task.isOverdue && <OverdueBadge />}
          {task.recurrence && <RepeatBadge recurrence={task.recurrence} />}
          {task.labels.map((l) => (
            <LabelChip key={l.id} label={l} />
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
          <TaskActions task={task} onChanged={changed} />
          <WatchButton task={task} onChanged={changed} />
        </div>
      </div>

      {task.project.archived && (
        <Alert tone="info">
          This task belongs to an archived project and is read-only.
        </Alert>
      )}
      {task.status === 'IN_REVIEW' && submission && (
        <Alert tone="info">
          <p className="font-medium">
            {isAdmin
              ? 'Waiting for your review.'
              : 'Waiting for the Admin to review.'}{' '}
            {submission.actor.name} wrote:
          </p>
          <p className="mt-1 whitespace-pre-line">{submission.note}</p>
        </Alert>
      )}
      {task.status === 'REVISION_REQUIRED' && feedback && (
        <div className="rounded-lg bg-orange-50 px-4 py-3 text-sm text-orange-900 ring-1 ring-inset ring-orange-600/20">
          <p className="font-medium">
            {feedback.type === 'REOPEN' ? 'Reopened' : 'Changes requested'} by{' '}
            {feedback.actor.name}
          </p>
          <p className="mt-1 whitespace-pre-line">{feedback.note}</p>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader title="Description" />
            <div className="px-5 py-4">
              {task.description ? (
                <p className="whitespace-pre-line text-sm leading-relaxed text-fg-muted">
                  {task.description}
                </p>
              ) : (
                <p className="text-sm text-fg-subtle">No description.</p>
              )}
            </div>
          </Card>

          <ChecklistCard task={task} onChanged={changed} />

          <Card>
            <div
              role="tablist"
              aria-label="Task sections"
              className="flex gap-1 overflow-x-auto border-b border-border px-3"
            >
              {TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  id={`tab-${t.id}`}
                  aria-selected={tab === t.id}
                  aria-controls={`panel-${t.id}`}
                  onClick={() => setTab(t.id)}
                  className={cn(
                    '-mb-px whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium',
                    tab === t.id
                      ? 'border-royal-600 text-royal-700'
                      : 'border-transparent text-fg-subtle hover:text-fg',
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div
              role="tabpanel"
              id={`panel-${tab}`}
              aria-labelledby={`tab-${tab}`}
              className="p-5"
            >
              {tab === 'updates' && (
                <TaskUpdates
                  key={version}
                  task={task}
                  onPosted={() => changed()}
                />
              )}
              {tab === 'comments' && <TaskComments task={task} />}
              {tab === 'files' && (
                <FilesPanel
                  ownerType="TASK"
                  ownerId={task.id}
                  canUpload={
                    !task.project.archived && task.status !== 'COMPLETED'
                  }
                  emptyText="No files on this task yet. Files attached to progress updates show with each update."
                />
              )}
              {tab === 'history' && (
                <TaskHistory taskId={task.id} version={version} />
              )}
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Details" />
            <dl className="divide-y divide-border px-5 text-sm">
              {(
                [
                  ['Project', task.project.name],
                  ['Milestone', task.milestone?.title ?? '—'],
                  ['Start date', formatDay(task.startDate)],
                  ['Due date', formatDay(task.dueDate)],
                  [
                    'Estimate',
                    task.estimateHours != null
                      ? `${task.estimateHours} h`
                      : '—',
                  ],
                  ['Created by', task.createdBy.name],
                  ['Created', formatDate(task.createdAt, user?.timezone)],
                  ...(task.completedAt
                    ? [
                        [
                          'Completed',
                          formatDate(task.completedAt, user?.timezone),
                        ],
                      ]
                    : []),
                ] as [string, string][]
              ).map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4 py-2.5">
                  <dt className="text-fg-subtle">{label}</dt>
                  <dd className="text-right font-medium text-fg">{value}</dd>
                </div>
              ))}
            </dl>
          </Card>

          <AssigneesCard task={task} onChanged={changed} />
          <DependenciesCard task={task} onChanged={changed} />
          <LabelsCard task={task} onChanged={changed} />
          {(task.recurredFrom || task.nextOccurrence) && (
            <Card>
              <CardHeader title="Repeats" />
              <div className="space-y-1.5 px-5 py-4 text-sm">
                {task.recurredFrom && (
                  <p className="text-fg-muted">
                    Previous:{' '}
                    <Link
                      href={`/tasks/${task.recurredFrom.id}`}
                      className="font-medium text-royal-700 hover:underline"
                    >
                      {task.recurredFrom.ref}
                    </Link>
                  </p>
                )}
                {task.nextOccurrence && (
                  <p className="text-fg-muted">
                    Next:{' '}
                    <Link
                      href={`/tasks/${task.nextOccurrence.id}`}
                      className="font-medium text-royal-700 hover:underline"
                    >
                      {task.nextOccurrence.ref}
                    </Link>
                  </p>
                )}
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

function AssigneesCard({
  task,
  onChanged,
}: {
  task: TaskDetail;
  onChanged: (task: TaskDetail) => void;
}) {
  const [open, setOpen] = useState(false);
  const [members, setMembers] = useState<ProjectMemberView[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canAssign = task.allowedActions.includes('assign');

  async function openDialog() {
    setError(null);
    setSelected(task.assignees.map((a) => a.id));
    setOpen(true);
    try {
      const list = await projectsApi.listMembers(task.project.id);
      setMembers(list.filter((m) => m.role === 'MEMBER' && m.isActive));
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      onChanged(await tasksApi.setAssignees(task.id, selected));
      setOpen(false);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title={`Assignees (${task.assignees.length})`}
        action={
          canAssign ? (
            <Button variant="secondary" size="sm" onClick={openDialog}>
              <UserCog className="size-3.5" aria-hidden="true" />
              Change
            </Button>
          ) : undefined
        }
      />
      {task.assignees.length === 0 ? (
        <p className="px-5 py-4 text-sm text-fg-subtle">
          Nobody is assigned yet.
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {task.assignees.map((a) => (
            <li key={a.id} className="flex items-center gap-3 px-5 py-3">
              <span
                aria-hidden="true"
                className={cn(
                  'flex size-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold',
                  avatarTone(a.name),
                )}
              >
                {initials(a.name)}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-fg">
                  {a.name}
                  {!a.isActive && (
                    <span className="font-normal text-fg-subtle">
                      {' '}
                      (deactivated)
                    </span>
                  )}
                </p>
                <div className="mt-1 flex items-center gap-2">
                  <ProgressBar value={a.progressPct ?? 0} className="flex-1" />
                  <span className="text-xs text-fg-subtle">
                    {a.progressPct === null ? 'No update' : `${a.progressPct}%`}
                  </span>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog
        open={open}
        title="Change assignees"
        description="Team Members of this project. Changes are recorded in the history."
        onClose={() => setOpen(false)}
      >
        {error && (
          <Alert tone="error" className="mb-4">
            {error}
          </Alert>
        )}
        <div className="max-h-72 space-y-2 overflow-y-auto">
          {members.map((m) => (
            <label
              key={m.id}
              className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm hover:bg-hover"
            >
              <input
                type="checkbox"
                className="size-4 accent-royal-600"
                checked={selected.includes(m.id)}
                onChange={() =>
                  setSelected((s) =>
                    s.includes(m.id)
                      ? s.filter((x) => x !== m.id)
                      : [...s, m.id],
                  )
                }
              />
              <span className="truncate">{m.name}</span>
            </label>
          ))}
          {members.length === 0 && !error && (
            <p className="text-sm text-fg-subtle">
              No active Team Members in this project.
            </p>
          )}
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button loading={saving} onClick={save}>
            Save
          </Button>
        </div>
      </Dialog>
    </Card>
  );
}
