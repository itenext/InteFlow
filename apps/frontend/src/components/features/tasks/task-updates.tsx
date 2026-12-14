'use client';

import { useEffect, useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import type { TaskDetail, TaskUpdateView } from '@inteflow/shared';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { useAuth } from '@/contexts/auth-context';
import { formatDateTime, initials } from '@/lib/format';
import { errorMessage } from '@/services/api-client';
import * as tasksApi from '@/services/tasks.api';
import { ProgressBar } from './task-badges';

const textareaClass =
  'block w-full rounded-lg border border-border bg-white px-3 py-2 text-sm text-slate-900 focus:border-royal-500 focus:outline-none focus:ring-2 focus:ring-royal-500/20';

/** Progress reports. Each assignee reports their own progress. */
export function TaskUpdates({
  task,
  onPosted,
}: {
  task: TaskDetail;
  onPosted: () => void;
}) {
  const { user } = useAuth();
  const [updates, setUpdates] = useState<TaskUpdateView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mine = task.assignees.find((a) => a.id === user?.id);
  const [summary, setSummary] = useState('');
  const [progress, setProgress] = useState(String(mine?.progressPct ?? 0));
  const [blocker, setBlocker] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const canPost = task.allowedActions.includes('postUpdate');

  useEffect(() => {
    let active = true;
    tasksApi
      .listUpdates(task.id)
      .then((list) => active && setUpdates(list))
      .catch((err) => active && setError(errorMessage(err)));
    return () => {
      active = false;
    };
  }, [task.id]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      setUpdates(
        await tasksApi.postUpdate(task.id, {
          summary,
          progressPct: Number(progress),
          blocker: blocker.trim() || null,
        }),
      );
      setSummary('');
      setBlocker('');
      onPosted();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      {canPost && (
        <form
          onSubmit={submit}
          className="space-y-3 rounded-lg border border-border bg-surface/60 p-4"
        >
          {formError && <Alert tone="error">{formError}</Alert>}
          <Field label="Progress update">
            {(id) => (
              <textarea
                id={id}
                rows={3}
                required
                minLength={3}
                maxLength={4000}
                placeholder="What did you get done?"
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                className={textareaClass}
              />
            )}
          </Field>
          <div className="grid gap-3 sm:grid-cols-[10rem_minmax(0,1fr)]">
            <Field label="Your progress (%)">
              {(id) => (
                <Input
                  id={id}
                  type="number"
                  min={0}
                  max={100}
                  step={5}
                  required
                  value={progress}
                  onChange={(e) => setProgress(e.target.value)}
                />
              )}
            </Field>
            <Field label="Blocker (optional)">
              {(id) => (
                <Input
                  id={id}
                  maxLength={2000}
                  placeholder="Anything stopping you?"
                  value={blocker}
                  onChange={(e) => setBlocker(e.target.value)}
                />
              )}
            </Field>
          </div>
          <div className="flex justify-end">
            <Button type="submit" size="sm" loading={saving}>
              Post update
            </Button>
          </div>
        </form>
      )}

      {error && <Alert tone="error">{error}</Alert>}
      {updates === null && !error && (
        <p className="py-6 text-center text-sm text-slate-500">Loading…</p>
      )}
      {updates?.length === 0 && (
        <p className="py-6 text-center text-sm text-slate-500">
          No progress updates yet.
        </p>
      )}
      <ol className="space-y-4">
        {updates?.map((u) => (
          <li key={u.id} className="flex gap-3">
            <span
              aria-hidden="true"
              className="flex size-8 shrink-0 items-center justify-center rounded-full bg-royal-100 text-[11px] font-semibold text-royal-800"
            >
              {initials(u.author.name)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm">
                <span className="font-medium text-navy-900">
                  {u.author.name}
                </span>{' '}
                <span className="text-xs text-slate-500">
                  {formatDateTime(u.createdAt, user?.timezone)}
                </span>
              </p>
              <p className="mt-0.5 whitespace-pre-line text-sm text-slate-700">
                {u.summary}
              </p>
              <div className="mt-2 flex max-w-xs items-center gap-2">
                <ProgressBar value={u.progressPct} className="flex-1" />
                <span className="text-xs text-slate-500">{u.progressPct}%</span>
              </div>
              {u.blocker && (
                <p className="mt-2 flex items-start gap-1.5 text-sm text-amber-800">
                  <TriangleAlert
                    className="mt-0.5 size-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>Blocker: {u.blocker}</span>
                </p>
              )}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
