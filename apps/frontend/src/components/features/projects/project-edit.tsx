'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import type { ProjectDetail } from '@inteflow/shared';
import { Alert } from '@/components/ui/alert';
import { errorMessage } from '@/services/api-client';
import * as projectsApi from '@/services/projects.api';
import { ProjectForm } from './project-form';

export function ProjectEditView() {
  const { id } = useParams<{ id: string }>();
  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    projectsApi
      .getProject(id)
      .then(setProject)
      .catch((err) => setError(errorMessage(err)));
  }, [id]);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Link
          href={`/projects/${id}`}
          className="inline-flex items-center gap-1 text-sm text-fg-subtle hover:text-fg"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to project
        </Link>
        <h1 className="mt-2 text-xl font-semibold tracking-tight text-fg sm:text-2xl">
          Edit project
        </h1>
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      {project?.archivedAt && (
        <Alert tone="info">
          This project is archived. Restore it before making changes.
        </Alert>
      )}
      {project && !project.archivedAt && <ProjectForm project={project} />}
      {!project && !error && (
        <p className="py-10 text-center text-sm text-fg-subtle">Loading…</p>
      )}
    </div>
  );
}
