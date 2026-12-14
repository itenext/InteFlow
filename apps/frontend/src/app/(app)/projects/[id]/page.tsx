import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ProjectDetailView } from '@/components/features/projects/project-detail';

export const metadata: Metadata = { title: 'Project' };

// Rendered after the session is restored in the browser (see the layout).
export const instant = false;

export default function ProjectPage() {
  return (
    <Suspense>
      <ProjectDetailView />
    </Suspense>
  );
}
