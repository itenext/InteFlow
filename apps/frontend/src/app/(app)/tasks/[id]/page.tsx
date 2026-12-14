import type { Metadata } from 'next';
import { Suspense } from 'react';
import { TaskDetailView } from '@/components/features/tasks/task-detail';

export const metadata: Metadata = { title: 'Task' };

// Rendered after the session is restored in the browser (see the layout).
export const instant = false;

export default function TaskPage() {
  return (
    <Suspense>
      <TaskDetailView />
    </Suspense>
  );
}
