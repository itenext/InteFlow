'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Archive,
  CalendarDays,
  FolderKanban,
  FolderPlus,
  Search,
  Users,
} from 'lucide-react';
import {
  PRIORITY_LABELS,
  PROJECT_STATUS_LABELS,
  type PaginationMeta,
  type Priority,
  type ProjectStatus,
  type ProjectSummary,
} from '@inteflow/shared';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/field';
import { useAuth } from '@/contexts/auth-context';
import { cn } from '@/lib/cn';
import { formatDay } from '@/lib/format';
import { errorMessage } from '@/services/api-client';
import * as projectsApi from '@/services/projects.api';
import {
  MilestoneProgress,
  PriorityBadge,
  ProjectStatusBadge,
} from './project-badges';
import { EmptyState } from '@/components/ui/empty-state';

const PAGE_SIZE = 12;
const STATUSES = ['PLANNED', 'ACTIVE', 'ON_HOLD', 'COMPLETED'] as const;
const PRIORITIES = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'] as const;

const SORTS: { value: projectsApi.ProjectSort; label: string }[] = [
  { value: 'updated', label: 'Recently updated' },
  { value: 'name', label: 'Name (A–Z)' },
  { value: 'targetDate', label: 'Target date' },
  { value: 'priority', label: 'Priority' },
  { value: 'created', label: 'Newest' },
];

export function ProjectsList() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<ProjectStatus | ''>('');
  const [priority, setPriority] = useState<Priority | ''>('');
  const [archived, setArchived] =
    useState<projectsApi.ArchivedFilter>('exclude');
  const [sort, setSort] = useState<projectsApi.ProjectSort>('updated');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await projectsApi.listProjects({
        search,
        status: archived === 'only' ? '' : status,
        priority,
        archived,
        sort,
        page,
        pageSize: PAGE_SIZE,
      });
      setProjects(result.data);
      setMeta(result.meta ?? null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [search, status, priority, archived, sort, page]);

  useEffect(() => {
    const timer = setTimeout(load, search ? 250 : 0);
    return () => clearTimeout(timer);
  }, [load, search]);

  const filtered =
    search !== '' || status !== '' || priority !== '' || archived !== 'exclude';

  /** Every filter change goes back to the first page. */
  const onFilter =
    <T,>(setter: (value: T) => void) =>
    (value: T) => {
      setter(value);
      setPage(1);
    };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-fg">
            {isAdmin ? 'Projects' : 'My Projects'}
          </h1>
          <p className="mt-1 text-sm text-fg-muted">
            {isAdmin
              ? 'Every project in Intenext Solutions. Projects are private to their members.'
              : 'Projects you are a member of.'}
          </p>
        </div>
        {isAdmin && (
          <Link
            href="/projects/new"
            className="inline-flex items-center justify-center gap-2 rounded-md bg-primary h-8 px-3 text-sm font-medium text-white transition-colors hover:bg-primary-hover"
          >
            <FolderPlus className="size-4" aria-hidden="true" />
            New project
          </Link>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))]">
        <div className="relative sm:col-span-2 lg:col-span-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-subtle"
            aria-hidden="true"
          />
          <Input
            type="search"
            aria-label="Search by name or key"
            placeholder="Search by name or key"
            className="pl-9"
            value={search}
            onChange={(e) => onFilter(setSearch)(e.target.value)}
          />
        </div>
        <Select
          aria-label="Status"
          value={archived === 'only' ? '' : status}
          disabled={archived === 'only'}
          onChange={(e) =>
            onFilter(setStatus)(e.target.value as ProjectStatus | '')
          }
        >
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {PROJECT_STATUS_LABELS[s]}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Priority"
          value={priority}
          onChange={(e) =>
            onFilter(setPriority)(e.target.value as Priority | '')
          }
        >
          <option value="">All priorities</option>
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {PRIORITY_LABELS[p]}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Archived projects"
          value={archived}
          onChange={(e) =>
            onFilter(setArchived)(e.target.value as projectsApi.ArchivedFilter)
          }
        >
          <option value="exclude">Hide archived</option>
          <option value="include">Include archived</option>
          <option value="only">Archived only</option>
        </Select>
        <Select
          aria-label="Sort by"
          value={sort}
          onChange={(e) =>
            onFilter(setSort)(e.target.value as projectsApi.ProjectSort)
          }
        >
          {SORTS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </Select>
      </div>

      {error && <Alert tone="error">{error}</Alert>}

      {loading && projects.length === 0 && (
        <p className="py-10 text-center text-sm text-fg-subtle">Loading…</p>
      )}

      {!loading && !error && projects.length === 0 && (
        <Card>
          <EmptyState
            icon={filtered ? Search : FolderKanban}
            title={
              filtered ? 'No projects match these filters' : 'No projects yet'
            }
            description={
              filtered
                ? 'Try a different search or filter.'
                : isAdmin
                  ? 'Create the first project to start organising work.'
                  : 'When the Admin adds you to a project, it appears here.'
            }
          />
        </Card>
      )}

      {projects.length > 0 && (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {projects.map((project) => (
            <li key={project.id}>
              <ProjectCard project={project} />
            </li>
          ))}
        </ul>
      )}

      {meta && meta.totalPages > 1 && (
        <div className="flex items-center justify-between text-sm">
          <span className="text-fg-subtle">
            Page {meta.page} of {meta.totalPages} · {meta.total} projects
          </span>
          <div className="flex gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
            >
              Previous
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={page >= meta.totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function ProjectCard({ project }: { project: ProjectSummary }) {
  return (
    <Link
      href={`/projects/${project.id}`}
      className="flex h-full flex-col gap-4 rounded-[var(--radius-card)] border border-border bg-panel p-5 shadow-[var(--shadow-card)] transition-colors hover:border-royal-300 focus-visible:outline-2 focus-visible:outline-royal-500"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span
            aria-hidden="true"
            className={cn(
              'flex size-9 shrink-0 items-center justify-center rounded-md border border-border bg-surface text-sm font-semibold text-fg-muted',
            )}
          >
            {project.name.trim().charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-[15px] font-semibold text-fg">
              {project.name}
            </h2>
            <p className="font-mono text-xs text-fg-subtle">{project.key}</p>
          </div>
        </div>
        {project.archivedAt ? (
          <span className="inline-flex items-center gap-1 text-xs text-fg-subtle">
            <Archive className="size-3.5" aria-hidden="true" />
            Archived
          </span>
        ) : (
          <ProjectStatusBadge status={project.status} />
        )}
      </div>

      {project.description && (
        <p className="line-clamp-2 text-sm text-fg-muted">
          {project.description}
        </p>
      )}

      <div className="mt-auto space-y-3">
        <MilestoneProgress {...project.milestones} />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-fg-muted">
          <PriorityBadge priority={project.priority} />
          <span className="inline-flex items-center gap-1">
            <Users className="size-3.5" aria-hidden="true" />
            {project.memberCount}
          </span>
          <span className="inline-flex items-center gap-1">
            <CalendarDays className="size-3.5" aria-hidden="true" />
            {project.targetDate
              ? formatDay(project.targetDate)
              : 'No target date'}
          </span>
        </div>
        <p className="text-xs text-fg-subtle">
          Owner: <span className="text-fg-muted">{project.owner.name}</span>
        </p>
      </div>
    </Link>
  );
}
