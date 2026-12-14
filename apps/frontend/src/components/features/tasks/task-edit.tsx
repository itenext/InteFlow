'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import type { TaskDetail } from '@inteflow/shared';
import { Alert } from '@/components/ui/alert';
import { errorMessage } from '@/services/api-client';
import * as tasksApi from '@/services/tasks.api';
import { TaskForm } from './task-form';

export function TaskEditView() {
  const { id } = useParams<{ id: string }>();
  const [task, setTask] = useState<TaskDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    tasksApi
      .getTask(id)
      .then(setTask)
      .catch((err) => setError(errorMessage(err)));
  }, [id]);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Link
          href={`/tasks/${id}`}
          className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-navy-900"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to task
        </Link>
        <h1 className="mt-2 text-xl font-semibold tracking-tight text-navy-900 sm:text-2xl">
          Edit {task ? task.ref : 'task'}
        </h1>
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      {task && !task.allowedActions.includes('edit') && (
        <Alert tone="info">
          This task cannot be edited now (it is completed or its project is
          archived).
        </Alert>
      )}
      {task?.allowedActions.includes('edit') && <TaskForm task={task} />}
      {!task && !error && (
        <p className="py-10 text-center text-sm text-slate-500">Loading…</p>
      )}
    </div>
  );
}
