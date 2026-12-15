import type { Metadata } from 'next';
import { TasksList } from '@/components/features/tasks/tasks-list';

export const metadata: Metadata = { title: 'My Tasks' };

// Rendered after the session is restored in the browser (see the layout).
export const instant = false;

export default function MyTasksPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-fg sm:text-2xl">
          My Tasks
        </h1>
        <p className="mt-1 text-sm text-fg-muted">
          Tasks assigned to you, across your projects.
        </p>
      </div>
      <TasksList mine />
    </div>
  );
}
