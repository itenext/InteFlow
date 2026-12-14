import type { Metadata } from 'next';
import { Suspense } from 'react';
import { RequireRole } from '@/components/layout/require-role';
import { ProjectEditView } from '@/components/features/projects/project-edit';

export const metadata: Metadata = { title: 'Edit project' };

// Rendered after the session is restored in the browser (see the layout).
export const instant = false;

export default function EditProjectPage() {
  return (
    <RequireRole role="ADMIN">
      <Suspense>
        <ProjectEditView />
      </Suspense>
    </RequireRole>
  );
}
