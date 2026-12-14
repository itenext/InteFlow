import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { RequireRole } from '@/components/layout/require-role';
import { NewTaskForm } from '@/components/features/tasks/new-task';

export const metadata: Metadata = { title: 'New task' };

// Rendered after the session is restored in the browser (see the layout).
export const instant = false;

export default function NewTaskPage() {
  return (
    <RequireRole role="ADMIN">
      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <Link
            href="/tasks"
            className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-navy-900"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Tasks
          </Link>
          <h1 className="mt-2 text-xl font-semibold tracking-tight text-navy-900 sm:text-2xl">
            New task
          </h1>
        </div>
        <Suspense>
          <NewTaskForm />
        </Suspense>
      </div>
    </RequireRole>
  );
}
