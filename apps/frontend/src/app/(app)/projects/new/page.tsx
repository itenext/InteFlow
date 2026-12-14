import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { RequireRole } from '@/components/layout/require-role';
import { ProjectForm } from '@/components/features/projects/project-form';

export const metadata: Metadata = { title: 'New project' };

// Rendered after the session is restored in the browser (see the layout).
export const instant = false;

export default function NewProjectPage() {
  return (
    <RequireRole role="ADMIN">
      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <Link
            href="/projects"
            className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-navy-900"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Projects
          </Link>
          <h1 className="mt-2 text-xl font-semibold tracking-tight text-navy-900 sm:text-2xl">
            New project
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Projects are private: only their members and the Admin can see them.
          </p>
        </div>
        <ProjectForm />
      </div>
    </RequireRole>
  );
}
