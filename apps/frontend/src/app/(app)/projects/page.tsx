import type { Metadata } from 'next';
import { ProjectsList } from '@/components/features/projects/projects-list';

export const metadata: Metadata = { title: 'Projects' };

// Rendered after the session is restored in the browser (see the layout).
export const instant = false;

export default function ProjectsPage() {
  return <ProjectsList />;
}
