'use client';

import { useSearchParams } from 'next/navigation';
import { TaskForm } from './task-form';

/** Reads ?projectId= so "New task" from a project preselects it. */
export function NewTaskForm() {
  const projectId = useSearchParams().get('projectId') ?? undefined;
  return <TaskForm initialProjectId={projectId} />;
}
