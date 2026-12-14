'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Archive, ArchiveRestore, ArrowLeft, Pencil } from 'lucide-react';
import type { ProjectDetail } from '@inteflow/shared';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { cn } from '@/lib/cn';
import { ApiRequestError, errorMessage } from '@/services/api-client';
import * as projectsApi from '@/services/projects.api';
import { PriorityBadge, ProjectStatusBadge } from './project-badges';
import { ProjectActivity } from './project-activity';
import { ProjectMembers } from './project-members';
import { ProjectMilestones } from './project-milestones';
import { ProjectOverview } from './project-overview';
import { TasksList } from '../tasks/tasks-list';
import { FilesPanel } from '../collaboration/attachments';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'members', label: 'Members' },
  { id: 'milestones', label: 'Milestones' },
  { id: 'files', label: 'Files' },
  { id: 'activity', label: 'Activity' },
] as const;
type Tab = (typeof TABS)[number]['id'];

export function ProjectDetailView() {
  const { id } = useParams<{ id: string }>();
  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [tab, setTab] = useState<Tab>('overview');
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [acting, setActing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  // Bumped after changes so the Activity tab shows them.
  const [version, setVersion] = useState(0);

  const load = useCallback(async () => {
    try {
      setProject(await projectsApi.getProject(id));
      setError(null);
    } catch (err) {
      if (err instanceof ApiRequestError && err.statusCode === 404) {
        setNotFound(true);
      } else {
        setError(errorMessage(err));
      }
    }
  }, [id]);

  useEffect(() => {
    // Deferred so the effect itself does not set state synchronously.
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  const refresh = useCallback(async () => {
    await load();
    setVersion((v) => v + 1);
  }, [load]);

  async function toggleArchive() {
    if (!project) return;
    setActing(true);
    setActionError(null);
    try {
      const saved = project.archivedAt
        ? await projectsApi.unarchiveProject(project.id)
        : await projectsApi.archiveProject(project.id);
      setProject(saved);
      setVersion((v) => v + 1);
      setConfirmArchive(false);
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setActing(false);
    }
  }

  if (notFound) {
    return (
      <div className="flex flex-col items-center gap-3 py-16 text-center">
        <h1 className="text-lg font-semibold text-navy-900">
          Project not found
        </h1>
        <p className="text-sm text-slate-500">
          It does not exist, or you are not a member of it.
        </p>
        <Link href="/projects" className="text-sm font-medium text-royal-700">
          Back to projects
        </Link>
      </div>
    );
  }
  if (error) return <Alert tone="error">{error}</Alert>;
  if (!project) {
    return <p className="py-10 text-center text-sm text-slate-500">Loading…</p>;
  }

  const archived = Boolean(project.archivedAt);
  const editable = project.canManage && !archived;

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/projects"
          className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-navy-900"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Projects
        </Link>
        <div className="mt-2 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <p className="font-mono text-xs font-medium text-royal-700">
              {project.key}
            </p>
            <h1 className="mt-0.5 text-xl font-semibold tracking-tight text-navy-900 sm:text-2xl">
              {project.name}
            </h1>
            <div className="mt-2 flex flex-wrap gap-2">
              <ProjectStatusBadge status={project.status} />
              <PriorityBadge priority={project.priority} />
            </div>
          </div>
          {project.canManage && (
            <div className="flex shrink-0 gap-2">
              {editable && (
                <Link
                  href={`/projects/${project.id}/edit`}
                  className="inline-flex items-center gap-2 rounded-lg border border-border bg-white px-4 py-2 text-sm font-medium text-navy-800 hover:bg-surface"
                >
                  <Pencil className="size-4" aria-hidden="true" />
                  Edit
                </Link>
              )}
              <Button
                variant="secondary"
                onClick={() => {
                  setActionError(null);
                  setConfirmArchive(true);
                }}
              >
                {archived ? (
                  <ArchiveRestore className="size-4" aria-hidden="true" />
                ) : (
                  <Archive className="size-4" aria-hidden="true" />
                )}
                {archived ? 'Restore' : 'Archive'}
              </Button>
            </div>
          )}
        </div>
      </div>

      {archived && (
        <Alert tone="info">
          This project is archived and read-only.
          {project.canManage && ' Restore it to make changes.'}
        </Alert>
      )}

      <div
        role="tablist"
        aria-label="Project sections"
        className="flex gap-1 overflow-x-auto border-b border-border"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            onClick={() => setTab(t.id)}
            className={cn(
              '-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors',
              tab === t.id
                ? 'border-royal-600 text-royal-700'
                : 'border-transparent text-slate-500 hover:text-navy-900',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'overview' && <ProjectOverview project={project} />}
        {tab === 'tasks' && (
          <TasksList projectId={project.id} canCreate={editable} />
        )}
        {tab === 'members' && (
          <ProjectMembers
            project={project}
            editable={editable}
            onChanged={refresh}
          />
        )}
        {tab === 'milestones' && (
          <ProjectMilestones
            project={project}
            editable={editable}
            onChanged={refresh}
          />
        )}
        {tab === 'files' && (
          <Card className="p-5">
            <FilesPanel
              ownerType="PROJECT"
              ownerId={project.id}
              canUpload={!archived}
              emptyText="No project files yet."
            />
          </Card>
        )}
        {tab === 'activity' && (
          <ProjectActivity projectId={project.id} version={version} />
        )}
      </div>

      <Dialog
        open={confirmArchive}
        title={archived ? 'Restore this project?' : 'Archive this project?'}
        description={
          archived
            ? 'It returns to its previous status and can be changed again.'
            : 'It is hidden from project lists and becomes read-only. Nothing is deleted, and you can restore it later.'
        }
        onClose={() => setConfirmArchive(false)}
      >
        {actionError && (
          <Alert tone="error" className="mb-4">
            {actionError}
          </Alert>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmArchive(false)}>
            Cancel
          </Button>
          <Button loading={acting} onClick={toggleArchive}>
            {archived ? 'Restore project' : 'Archive project'}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
