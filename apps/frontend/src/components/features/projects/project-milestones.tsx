'use client';

import { useCallback, useEffect, useState } from 'react';
import { Flag, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  MILESTONE_STATUS_LABELS,
  type MilestoneStatus,
  type MilestoneView,
  type ProjectDetail,
} from '@inteflow/shared';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/field';
import { useAuth } from '@/contexts/auth-context';
import { cn } from '@/lib/cn';
import { formatDay, todayIn } from '@/lib/format';
import { errorMessage } from '@/services/api-client';
import * as projectsApi from '@/services/projects.api';
import { MilestoneStatusBadge } from './project-badges';

const STATUSES: MilestoneStatus[] = ['PLANNED', 'IN_PROGRESS', 'COMPLETED'];

type DialogState =
  | { kind: 'form'; milestone?: MilestoneView }
  | { kind: 'delete'; milestone: MilestoneView }
  | null;

export function ProjectMilestones({
  project,
  editable,
  onChanged,
}: {
  project: ProjectDetail;
  editable: boolean;
  onChanged: () => Promise<void>;
}) {
  const { user } = useAuth();
  const [milestones, setMilestones] = useState<MilestoneView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [saving, setSaving] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const today = todayIn(user?.timezone);

  const load = useCallback(async () => {
    try {
      setMilestones(await projectsApi.listMilestones(project.id));
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [project.id]);

  useEffect(() => {
    // Deferred so the effect itself does not set state synchronously.
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  async function save(input: projectsApi.MilestoneInput) {
    setSaving(true);
    setDialogError(null);
    try {
      if (dialog?.kind === 'form' && dialog.milestone) {
        await projectsApi.updateMilestone(
          project.id,
          dialog.milestone.id,
          input,
        );
      } else {
        await projectsApi.createMilestone(project.id, input);
      }
      setDialog(null);
      await Promise.all([load(), onChanged()]);
    } catch (err) {
      setDialogError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (dialog?.kind !== 'delete') return;
    setSaving(true);
    setDialogError(null);
    try {
      await projectsApi.deleteMilestone(project.id, dialog.milestone.id);
      setDialog(null);
      await Promise.all([load(), onChanged()]);
    } catch (err) {
      setDialogError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  const open = (state: DialogState) => {
    setDialogError(null);
    setDialog(state);
  };

  return (
    <Card>
      <CardHeader
        title="Milestones"
        description="Key checkpoints, ordered by due date."
        action={
          editable ? (
            <Button size="sm" onClick={() => open({ kind: 'form' })}>
              <Plus className="size-3.5" aria-hidden="true" />
              Add milestone
            </Button>
          ) : undefined
        }
      />
      {error && (
        <div className="p-5">
          <Alert tone="error">{error}</Alert>
        </div>
      )}
      {loading && (
        <p className="px-5 py-8 text-center text-sm text-fg-subtle">Loading…</p>
      )}
      {!loading && !error && milestones.length === 0 && (
        <p className="px-5 py-10 text-center text-sm text-fg-subtle">
          No milestones yet.
        </p>
      )}
      <ul className="divide-y divide-border">
        {milestones.map((m) => {
          const overdue =
            m.status !== 'COMPLETED' && m.dueDate !== null && m.dueDate < today;
          return (
            <li
              key={m.id}
              className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-start sm:justify-between"
            >
              <div className="flex min-w-0 gap-3">
                <Flag
                  className={cn(
                    'mt-0.5 size-4 shrink-0',
                    m.status === 'COMPLETED'
                      ? 'text-emerald-600'
                      : 'text-fg-subtle',
                  )}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-fg">{m.title}</p>
                  {m.description && (
                    <p className="mt-0.5 whitespace-pre-line text-sm text-fg-muted">
                      {m.description}
                    </p>
                  )}
                  <p
                    className={cn(
                      'mt-1 text-xs',
                      overdue ? 'font-medium text-red-700' : 'text-fg-subtle',
                    )}
                  >
                    {m.dueDate ? `Due ${formatDay(m.dueDate)}` : 'No due date'}
                    {overdue && ' · Overdue'}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2 pl-7 sm:pl-0">
                <MilestoneStatusBadge status={m.status} />
                {editable && (
                  <>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Edit ${m.title}`}
                      onClick={() => open({ kind: 'form', milestone: m })}
                    >
                      <Pencil className="size-3.5" aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-red-700"
                      aria-label={`Delete ${m.title}`}
                      onClick={() => open({ kind: 'delete', milestone: m })}
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </Button>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <Dialog
        open={dialog?.kind === 'form'}
        title={
          dialog?.kind === 'form' && dialog.milestone
            ? 'Edit milestone'
            : 'Add milestone'
        }
        onClose={() => setDialog(null)}
      >
        {dialog?.kind === 'form' && (
          <MilestoneForm
            key={dialog.milestone?.id ?? 'new'}
            initial={dialog.milestone}
            error={dialogError}
            saving={saving}
            onSubmit={save}
            onCancel={() => setDialog(null)}
          />
        )}
      </Dialog>

      <Dialog
        open={dialog?.kind === 'delete'}
        title="Delete this milestone?"
        description={
          dialog?.kind === 'delete'
            ? `"${dialog.milestone.title}" will be removed. The project's activity keeps a record of it.`
            : undefined
        }
        onClose={() => setDialog(null)}
      >
        {dialogError && (
          <Alert tone="error" className="mb-4">
            {dialogError}
          </Alert>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDialog(null)}>
            Cancel
          </Button>
          <Button variant="danger" loading={saving} onClick={remove}>
            Delete
          </Button>
        </div>
      </Dialog>
    </Card>
  );
}

function MilestoneForm({
  initial,
  error,
  saving,
  onSubmit,
  onCancel,
}: {
  initial?: MilestoneView;
  error: string | null;
  saving: boolean;
  onSubmit: (input: projectsApi.MilestoneInput) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [dueDate, setDueDate] = useState(initial?.dueDate ?? '');
  const [status, setStatus] = useState<MilestoneStatus>(
    initial?.status ?? 'PLANNED',
  );

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit({
          title,
          description: description.trim() || null,
          dueDate: dueDate || null,
          status,
        });
      }}
    >
      {error && <Alert tone="error">{error}</Alert>}
      <Field label="Title">
        {(id) => (
          <Input
            id={id}
            required
            minLength={2}
            maxLength={160}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        )}
      </Field>
      <Field label="Description" hint="Optional.">
        {(id, hint) => (
          <textarea
            id={id}
            aria-describedby={hint}
            rows={3}
            maxLength={2000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="block w-full rounded-md border border-border-strong bg-panel shadow-sm px-3 py-1.5 text-sm text-fg focus:border-royal-500 focus:outline-none focus:ring-2 focus:ring-royal-500/20"
          />
        )}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Due date">
          {(id) => (
            <Input
              id={id}
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
          )}
        </Field>
        <Field label="Status">
          {(id) => (
            <Select
              id={id}
              value={status}
              onChange={(e) => setStatus(e.target.value as MilestoneStatus)}
            >
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {MILESTONE_STATUS_LABELS[s]}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" loading={saving}>
          {initial ? 'Save changes' : 'Add milestone'}
        </Button>
      </div>
    </form>
  );
}
