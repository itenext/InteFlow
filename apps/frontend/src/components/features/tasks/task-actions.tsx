'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  CircleCheck,
  CirclePause,
  CirclePlay,
  Pencil,
  RotateCcw,
  Send,
  Undo2,
} from 'lucide-react';
import type { TaskAction, TaskDetail } from '@inteflow/shared';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { errorMessage } from '@/services/api-client';
import * as tasksApi from '@/services/tasks.api';

type DialogKind = 'submit' | 'approve' | 'requestChanges' | 'reopen' | 'hold';

const DIALOGS: Record<
  DialogKind,
  {
    title: string;
    description: string;
    label: string;
    required: boolean;
    confirm: string;
    danger?: boolean;
  }
> = {
  submit: {
    title: 'Submit for review',
    description:
      'The Admin reviews the work and approves it or asks for changes.',
    label: 'What did you do?',
    required: true,
    confirm: 'Submit for review',
  },
  approve: {
    title: 'Approve and complete',
    description:
      'The task becomes Completed. You can reopen it later if needed.',
    label: 'Feedback (optional)',
    required: false,
    confirm: 'Approve',
  },
  requestChanges: {
    title: 'Request changes',
    description: 'The task goes back to the assignees as Revision Required.',
    label: 'What needs to change?',
    required: true,
    confirm: 'Request changes',
    danger: true,
  },
  reopen: {
    title: 'Reopen task',
    description:
      'The task goes back to Revision Required so the assignees can fix it.',
    label: 'Reason',
    required: true,
    confirm: 'Reopen',
    danger: true,
  },
  hold: {
    title: 'Put on hold',
    description:
      'Work pauses. Resuming returns the task to its current status.',
    label: 'Reason (optional)',
    required: false,
    confirm: 'Put on hold',
  },
};

/** The workflow buttons the signed-in user may use, with their dialogs. */
export function TaskActions({
  task,
  onChanged,
}: {
  task: TaskDetail;
  onChanged: (task: TaskDetail) => void;
}) {
  const [dialog, setDialog] = useState<DialogKind | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<TaskAction | DialogKind | null>(null);
  const [error, setError] = useState<string | null>(null);
  const can = (a: TaskAction) => task.allowedActions.includes(a);

  async function run(
    kind: TaskAction | DialogKind,
    call: () => Promise<TaskDetail>,
  ) {
    setBusy(kind);
    setError(null);
    try {
      onChanged(await call());
      setDialog(null);
      setText('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  function confirm() {
    if (!dialog) return;
    const value = text.trim();
    const calls: Record<DialogKind, () => Promise<TaskDetail>> = {
      submit: () => tasksApi.submitTask(task.id, value),
      approve: () => tasksApi.reviewTask(task.id, 'APPROVE', value || null),
      requestChanges: () =>
        tasksApi.reviewTask(task.id, 'REQUEST_CHANGES', value),
      reopen: () => tasksApi.reopenTask(task.id, value),
      hold: () => tasksApi.holdTask(task.id, value || null),
    };
    void run(dialog, calls[dialog]);
  }

  const open = (kind: DialogKind) => {
    setError(null);
    setText('');
    setDialog(kind);
  };
  const config = dialog ? DIALOGS[dialog] : null;

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {can('start') && (
          <Button
            loading={busy === 'start'}
            onClick={() => run('start', () => tasksApi.startTask(task.id))}
          >
            <CirclePlay className="size-4" aria-hidden="true" />
            Start work
          </Button>
        )}
        {can('submit') && (
          <Button onClick={() => open('submit')}>
            <Send className="size-4" aria-hidden="true" />
            Submit for review
          </Button>
        )}
        {can('approve') && (
          <Button onClick={() => open('approve')}>
            <CircleCheck className="size-4" aria-hidden="true" />
            Approve
          </Button>
        )}
        {can('requestChanges') && (
          <Button variant="secondary" onClick={() => open('requestChanges')}>
            <Undo2 className="size-4" aria-hidden="true" />
            Request changes
          </Button>
        )}
        {can('reopen') && (
          <Button variant="secondary" onClick={() => open('reopen')}>
            <RotateCcw className="size-4" aria-hidden="true" />
            Reopen
          </Button>
        )}
        {can('resume') && (
          <Button
            variant="secondary"
            loading={busy === 'resume'}
            onClick={() => run('resume', () => tasksApi.resumeTask(task.id))}
          >
            <CirclePlay className="size-4" aria-hidden="true" />
            Resume
          </Button>
        )}
        {can('hold') && (
          <Button variant="secondary" onClick={() => open('hold')}>
            <CirclePause className="size-4" aria-hidden="true" />
            Hold
          </Button>
        )}
        {can('edit') && (
          <Link
            href={`/tasks/${task.id}/edit`}
            className="inline-flex items-center gap-2 rounded-md border border-border-strong bg-panel shadow-sm h-8 px-3 text-sm font-medium text-fg hover:bg-hover"
          >
            <Pencil className="size-4" aria-hidden="true" />
            Edit
          </Link>
        )}
      </div>
      {error && !dialog && (
        <Alert tone="error" className="mt-3">
          {error}
        </Alert>
      )}

      <Dialog
        open={dialog !== null}
        title={config?.title ?? ''}
        description={config?.description}
        onClose={() => setDialog(null)}
      >
        {config && (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              confirm();
            }}
          >
            {error && <Alert tone="error">{error}</Alert>}
            <Field label={config.label}>
              {(id) => (
                <textarea
                  id={id}
                  rows={4}
                  required={config.required}
                  minLength={config.required ? 3 : undefined}
                  maxLength={4000}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  className="block w-full rounded-md border border-border-strong bg-panel shadow-sm px-3 py-1.5 text-sm text-fg focus:border-royal-500 focus:outline-none focus:ring-2 focus:ring-royal-500/20"
                />
              )}
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setDialog(null)}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant={config.danger ? 'danger' : 'primary'}
                loading={busy === dialog}
              >
                {config.confirm}
              </Button>
            </div>
          </form>
        )}
      </Dialog>
    </>
  );
}
