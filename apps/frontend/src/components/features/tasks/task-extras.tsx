'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Ban,
  Bell,
  BellOff,
  Check,
  Link2,
  Plus,
  Repeat,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  CHECKLIST_ITEM_MAX,
  CHECKLIST_ITEMS_MAX,
  LABEL_COLORS,
  LABEL_NAME_MAX,
  TASK_RECURRENCE_LABELS,
  type LabelColor,
  type LabelView,
  type TaskDetail,
  type TaskLinkView,
  type TaskRecurrence,
  type TaskSummary,
} from '@inteflow/shared';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/field';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/services/api-client';
import * as tasksApi from '@/services/tasks.api';
import { TaskStatusBadge } from './task-badges';

const pill =
  'inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-xs font-medium ring-1 ring-inset';

export const LABEL_STYLES: Record<LabelColor, string> = {
  gray: 'bg-muted text-fg-muted ring-slate-500/20',
  red: 'bg-red-50 text-red-700 ring-red-600/20',
  orange: 'bg-orange-50 text-orange-700 ring-orange-600/20',
  amber: 'bg-amber-50 text-amber-800 ring-amber-600/20',
  emerald: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  sky: 'bg-sky-50 text-sky-700 ring-sky-600/20',
  royal: 'bg-royal-50 text-royal-700 ring-royal-600/20',
  violet: 'bg-violet-50 text-violet-700 ring-violet-600/20',
};

const DOT: Record<LabelColor, string> = {
  gray: 'bg-slate-400',
  red: 'bg-red-500',
  orange: 'bg-orange-500',
  amber: 'bg-amber-500',
  emerald: 'bg-emerald-500',
  sky: 'bg-sky-500',
  royal: 'bg-royal-500',
  violet: 'bg-violet-500',
};

export function LabelChip({ label }: { label: LabelView }) {
  return (
    <span className={cn(pill, LABEL_STYLES[label.color])}>{label.name}</span>
  );
}

/** Small markers for task lists: labels, checklist, blocked, repeats. */
export function TaskMarkers({ task }: { task: TaskSummary }) {
  if (
    task.labels.length === 0 &&
    !task.checklist &&
    !task.blocked &&
    !task.recurrence
  ) {
    return null;
  }
  return (
    <span className="mt-1 flex flex-wrap items-center gap-1.5">
      {task.blocked && (
        <span className={cn(pill, 'bg-red-50 text-red-700 ring-red-600/20')}>
          <Ban className="size-3" aria-hidden="true" />
          Blocked
        </span>
      )}
      {task.labels.map((l) => (
        <LabelChip key={l.id} label={l} />
      ))}
      {task.checklist && (
        <span
          className="inline-flex items-center gap-1 text-xs text-fg-subtle"
          title="Checklist"
        >
          <Check className="size-3" aria-hidden="true" />
          {task.checklist.done}/{task.checklist.total}
        </span>
      )}
      {task.recurrence && (
        <span
          className="inline-flex items-center text-fg-subtle"
          title={TASK_RECURRENCE_LABELS[task.recurrence]}
        >
          <Repeat className="size-3" aria-hidden="true" />
          <span className="sr-only">
            {TASK_RECURRENCE_LABELS[task.recurrence]}
          </span>
        </span>
      )}
    </span>
  );
}

export function RepeatBadge({ recurrence }: { recurrence: TaskRecurrence }) {
  return (
    <span className={cn(pill, 'bg-muted text-fg-muted ring-slate-500/20')}>
      <Repeat className="size-3" aria-hidden="true" />
      {TASK_RECURRENCE_LABELS[recurrence]}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Checklist
// ---------------------------------------------------------------------------

export function ChecklistCard({
  task,
  onChanged,
}: {
  task: TaskDetail;
  onChanged: (task: TaskDetail) => void;
}) {
  const canEdit = task.allowedActions.includes('checklist');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const items = task.checklistItems;
  const done = items.filter((i) => i.done).length;

  async function run(call: () => Promise<TaskDetail>) {
    setBusy(true);
    setError(null);
    try {
      onChanged(await call());
      return true;
    } catch (err) {
      setError(errorMessage(err));
      return false;
    } finally {
      setBusy(false);
    }
  }

  if (!canEdit && items.length === 0) return null;

  return (
    <Card>
      <CardHeader
        title="Checklist"
        description={
          items.length
            ? `${done} of ${items.length} done`
            : 'Break the task into small steps.'
        }
      />
      <div className="px-5 py-3">
        {items.length > 0 && (
          <div
            className="mb-3 h-1.5 overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-label="Checklist progress"
            aria-valuenow={done}
            aria-valuemin={0}
            aria-valuemax={items.length}
          >
            <div
              className="h-full rounded-full bg-emerald-500 transition-all"
              style={{ width: `${(done / items.length) * 100}%` }}
            />
          </div>
        )}
        {error && (
          <Alert tone="error" className="mb-3">
            {error}
          </Alert>
        )}
        <ul className="space-y-0.5">
          {items.map((item) => (
            <li
              key={item.id}
              className="group flex items-start gap-2.5 rounded-md px-1 py-1.5 hover:bg-hover"
            >
              <input
                type="checkbox"
                className="mt-0.5 size-4 shrink-0 accent-emerald-600"
                checked={item.done}
                disabled={!canEdit || busy}
                aria-label={item.text}
                onChange={(e) =>
                  void run(() =>
                    tasksApi.updateChecklistItem(task.id, item.id, {
                      done: e.target.checked,
                    }),
                  )
                }
              />
              <span
                className={cn(
                  'min-w-0 flex-1 text-sm',
                  item.done ? 'text-fg-subtle line-through' : 'text-fg',
                )}
              >
                {item.text}
                {item.done && item.doneBy && (
                  <span className="ml-2 text-xs text-fg-subtle no-underline">
                    {item.doneBy.name}
                  </span>
                )}
              </span>
              {canEdit && (
                <button
                  type="button"
                  aria-label={`Remove "${item.text}"`}
                  disabled={busy}
                  onClick={() =>
                    void run(() =>
                      tasksApi.removeChecklistItem(task.id, item.id),
                    )
                  }
                  className="rounded p-0.5 text-fg-subtle opacity-0 hover:bg-panel hover:text-red-600 focus:opacity-100 group-hover:opacity-100"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              )}
            </li>
          ))}
        </ul>
        {canEdit && items.length < CHECKLIST_ITEMS_MAX && (
          <form
            className="mt-2 flex gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (
                await run(() => tasksApi.addChecklistItem(task.id, text.trim()))
              ) {
                setText('');
              }
            }}
          >
            <Input
              aria-label="New checklist item"
              placeholder="Add an item"
              maxLength={CHECKLIST_ITEM_MAX}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <Button
              type="submit"
              variant="secondary"
              disabled={!text.trim() || busy}
            >
              <Plus className="size-4" aria-hidden="true" />
              Add
            </Button>
          </form>
        )}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Labels
// ---------------------------------------------------------------------------

export function LabelsCard({
  task,
  onChanged,
}: {
  task: TaskDetail;
  onChanged: (task: TaskDetail) => void;
}) {
  const canEdit = task.allowedActions.includes('edit');
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <CardHeader
        title="Labels"
        action={
          canEdit ? (
            <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
              <Tag className="size-3.5" aria-hidden="true" />
              Edit
            </Button>
          ) : undefined
        }
      />
      <div className="flex flex-wrap gap-1.5 px-5 py-4">
        {task.labels.length === 0 ? (
          <p className="text-sm text-fg-subtle">No labels.</p>
        ) : (
          task.labels.map((l) => <LabelChip key={l.id} label={l} />)
        )}
      </div>
      {open && (
        <LabelsDialog
          task={task}
          onClose={() => setOpen(false)}
          onSaved={(t) => {
            onChanged(t);
            setOpen(false);
          }}
        />
      )}
    </Card>
  );
}

function LabelsDialog({
  task,
  onClose,
  onSaved,
}: {
  task: TaskDetail;
  onClose: () => void;
  onSaved: (task: TaskDetail) => void;
}) {
  const [labels, setLabels] = useState<LabelView[] | null>(null);
  const [selected, setSelected] = useState(() => task.labels.map((l) => l.id));
  const [name, setName] = useState('');
  const [color, setColor] = useState<LabelColor>('royal');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    tasksApi
      .listLabels(task.project.id)
      .then((list) => active && setLabels(list))
      .catch((err) => active && setError(errorMessage(err)));
    return () => {
      active = false;
    };
  }, [task.project.id]);

  async function addLabel() {
    setBusy(true);
    setError(null);
    try {
      const list = await tasksApi.createLabel(task.project.id, {
        name: name.trim(),
        color,
      });
      setLabels(list);
      const created = list.find(
        (l) => l.name.toLowerCase() === name.trim().toLowerCase(),
      );
      if (created) setSelected((s) => [...s, created.id]);
      setName('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function removeLabel(label: LabelView) {
    setBusy(true);
    setError(null);
    try {
      setLabels(await tasksApi.deleteLabel(label.id));
      setSelected((s) => s.filter((id) => id !== label.id));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      title="Labels"
      description={`Labels belong to ${task.project.name}. Pick the ones for this task.`}
      onClose={onClose}
    >
      {error && (
        <Alert tone="error" className="mb-3">
          {error}
        </Alert>
      )}
      {labels === null && !error && (
        <p className="py-4 text-center text-sm text-fg-subtle">Loading…</p>
      )}
      {labels?.length === 0 && (
        <p className="text-sm text-fg-subtle">
          This project has no labels yet. Add the first one below.
        </p>
      )}
      <ul className="max-h-64 space-y-1 overflow-y-auto">
        {labels?.map((l) => (
          <li
            key={l.id}
            className="group flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-hover"
          >
            <input
              id={`label-${l.id}`}
              type="checkbox"
              className="size-4 accent-royal-600"
              checked={selected.includes(l.id)}
              onChange={() =>
                setSelected((s) =>
                  s.includes(l.id) ? s.filter((x) => x !== l.id) : [...s, l.id],
                )
              }
            />
            <label htmlFor={`label-${l.id}`} className="flex-1 cursor-pointer">
              <LabelChip label={l} />
            </label>
            <button
              type="button"
              aria-label={`Delete the label ${l.name} from the project`}
              title="Delete from the project (removes it from every task)"
              disabled={busy}
              onClick={() => void removeLabel(l)}
              className="rounded p-1 text-fg-subtle opacity-0 hover:text-red-600 focus:opacity-100 group-hover:opacity-100"
            >
              <Trash2 className="size-3.5" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-4 border-t border-border pt-4">
        <p className="mb-2 text-xs font-medium text-fg-muted">New label</p>
        <div className="flex gap-2">
          <Input
            aria-label="Label name"
            placeholder="e.g. Bug"
            maxLength={LABEL_NAME_MAX}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Button
            variant="secondary"
            disabled={!name.trim() || busy}
            onClick={() => void addLabel()}
          >
            Add
          </Button>
        </div>
        <div
          role="radiogroup"
          aria-label="Label colour"
          className="mt-2 flex gap-1.5"
        >
          {LABEL_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={color === c}
              aria-label={c}
              onClick={() => setColor(c)}
              className={cn(
                'size-6 rounded-full ring-offset-2 ring-offset-panel',
                DOT[c],
                color === c && 'ring-2 ring-fg',
              )}
            />
          ))}
        </div>
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button
          loading={busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              onSaved(await tasksApi.setTaskLabels(task.id, selected));
            } catch (err) {
              setError(errorMessage(err));
              setBusy(false);
            }
          }}
        >
          Save
        </Button>
      </div>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Blocked by / blocks
// ---------------------------------------------------------------------------

function LinkRow({
  link,
  onRemove,
}: {
  link: TaskLinkView;
  onRemove?: () => void;
}) {
  return (
    <li className="flex items-center gap-2 py-2">
      <Link
        href={`/tasks/${link.id}`}
        className="min-w-0 flex-1 text-sm hover:underline"
      >
        <span className="mr-1.5 font-mono text-xs text-royal-700">
          {link.ref}
        </span>
        <span className="text-fg">{link.title}</span>
      </Link>
      <TaskStatusBadge status={link.status} />
      {onRemove && (
        <button
          type="button"
          aria-label={`Remove the link to ${link.ref}`}
          onClick={onRemove}
          className="rounded p-0.5 text-fg-subtle hover:bg-hover hover:text-red-600"
        >
          <X className="size-3.5" aria-hidden="true" />
        </button>
      )}
    </li>
  );
}

export function DependenciesCard({
  task,
  onChanged,
}: {
  task: TaskDetail;
  onChanged: (task: TaskDetail) => void;
}) {
  const canEdit = task.allowedActions.includes('edit');
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const openBlockers = task.blockedBy.filter((t) => t.status !== 'COMPLETED');

  if (!canEdit && task.blockedBy.length === 0 && task.blocking.length === 0) {
    return null;
  }

  return (
    <Card>
      <CardHeader
        title="Dependencies"
        action={
          canEdit ? (
            <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
              <Link2 className="size-3.5" aria-hidden="true" />
              Link task
            </Button>
          ) : undefined
        }
      />
      <div className="px-5 py-3">
        {error && (
          <Alert tone="error" className="mb-2">
            {error}
          </Alert>
        )}
        {openBlockers.length > 0 && (
          <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-red-700">
            <Ban className="size-3.5" aria-hidden="true" />
            Waiting on {openBlockers.length} open task
            {openBlockers.length === 1 ? '' : 's'}
          </p>
        )}
        {(canEdit || task.blockedBy.length > 0) && (
          <p className="text-xs font-medium uppercase tracking-wide text-fg-subtle">
            Blocked by
          </p>
        )}
        {task.blockedBy.length === 0 ? (
          canEdit && <p className="py-2 text-sm text-fg-subtle">Nothing.</p>
        ) : (
          <ul className="divide-y divide-border">
            {task.blockedBy.map((t) => (
              <LinkRow
                key={t.id}
                link={t}
                onRemove={
                  canEdit
                    ? async () => {
                        setError(null);
                        try {
                          onChanged(
                            await tasksApi.removeBlocker(task.id, t.id),
                          );
                        } catch (err) {
                          setError(errorMessage(err));
                        }
                      }
                    : undefined
                }
              />
            ))}
          </ul>
        )}
        {task.blocking.length > 0 && (
          <>
            <p
              className={cn(
                'text-xs font-medium uppercase tracking-wide text-fg-subtle',
                (canEdit || task.blockedBy.length > 0) && 'mt-3',
              )}
            >
              Blocks
            </p>
            <ul className="divide-y divide-border">
              {task.blocking.map((t) => (
                <LinkRow key={t.id} link={t} />
              ))}
            </ul>
          </>
        )}
      </div>
      {open && (
        <BlockerDialog
          task={task}
          onClose={() => setOpen(false)}
          onSaved={(t) => {
            onChanged(t);
            setOpen(false);
          }}
        />
      )}
    </Card>
  );
}

function BlockerDialog({
  task,
  onClose,
  onSaved,
}: {
  task: TaskDetail;
  onClose: () => void;
  onSaved: (task: TaskDetail) => void;
}) {
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<TaskSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const linked = useMemo(
    () => new Set([task.id, ...task.blockedBy.map((t) => t.id)]),
    [task],
  );

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      tasksApi
        .listTasks({
          projectId: task.project.id,
          search: search.trim() || undefined,
          sort: 'updated',
          pageSize: 20,
        })
        .then((r) => active && setResults(r.data))
        .catch((err) => active && setError(errorMessage(err)));
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [search, task.project.id]);

  return (
    <Dialog
      open
      title="Blocked by"
      description={`Pick the task ${task.ref} has to wait for. Its people are told when that task is approved.`}
      onClose={onClose}
    >
      {error && (
        <Alert tone="error" className="mb-3">
          {error}
        </Alert>
      )}
      <Input
        aria-label="Find a task"
        placeholder="Search by title or ref"
        autoFocus
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <ul className="mt-3 max-h-72 divide-y divide-border overflow-y-auto">
        {results
          .filter((t) => !linked.has(t.id))
          .map((t) => (
            <li key={t.id}>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setError(null);
                  try {
                    onSaved(await tasksApi.addBlocker(task.id, t.id));
                  } catch (err) {
                    setError(errorMessage(err));
                    setBusy(false);
                  }
                }}
                className="flex w-full items-center gap-2 px-1 py-2 text-left hover:bg-hover"
              >
                <span className="font-mono text-xs text-royal-700">
                  {t.ref}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm text-fg">
                  {t.title}
                </span>
                <TaskStatusBadge status={t.status} />
              </button>
            </li>
          ))}
        {results.filter((t) => !linked.has(t.id)).length === 0 && (
          <li className="py-4 text-center text-sm text-fg-subtle">
            No other tasks found in this project.
          </li>
        )}
      </ul>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Watching
// ---------------------------------------------------------------------------

export function WatchButton({
  task,
  onChanged,
}: {
  task: TaskDetail;
  onChanged: (task: TaskDetail) => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex items-center gap-2">
      <Button
        variant="secondary"
        size="sm"
        loading={busy}
        aria-pressed={task.watching}
        title={
          task.watching
            ? 'Stop getting this task’s comments and review results'
            : 'Get this task’s comments and review results'
        }
        onClick={async () => {
          setBusy(true);
          try {
            onChanged(await tasksApi.setWatching(task.id, !task.watching));
          } finally {
            setBusy(false);
          }
        }}
      >
        {task.watching ? (
          <BellOff className="size-3.5" aria-hidden="true" />
        ) : (
          <Bell className="size-3.5" aria-hidden="true" />
        )}
        {task.watching ? 'Watching' : 'Watch'}
      </Button>
      {task.watchers.length > 0 && (
        <span
          className="text-xs text-fg-subtle"
          title={task.watchers.map((w) => w.name).join(', ')}
        >
          {task.watchers.length} watching
        </span>
      )}
    </div>
  );
}
