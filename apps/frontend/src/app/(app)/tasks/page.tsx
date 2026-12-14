import type { Metadata } from 'next';
import { RequireRole } from '@/components/layout/require-role';
import { TasksList } from '@/components/features/tasks/tasks-list';

export const metadata: Metadata = { title: 'Tasks' };

// Rendered after the session is restored in the browser (see the layout).
export const instant = false;

export default function TasksPage() {
  return (
    <RequireRole role="ADMIN">
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-navy-900 sm:text-2xl">
            Tasks
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Every task across projects. Choose &ldquo;In Review&rdquo; to see
            what is waiting for your approval.
          </p>
        </div>
        <TasksList canCreate />
      </div>
    </RequireRole>
  );
}
