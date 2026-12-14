import type { Metadata } from 'next';
import { Suspense } from 'react';
import { RequireRole } from '@/components/layout/require-role';
import { TaskEditView } from '@/components/features/tasks/task-edit';

export const metadata: Metadata = { title: 'Edit task' };

// Rendered after the session is restored in the browser (see the layout).
export const instant = false;

export default function EditTaskPage() {
  return (
    <RequireRole role="ADMIN">
      <Suspense>
        <TaskEditView />
      </Suspense>
    </RequireRole>
  );
}
