'use client';

import type { ProjectDetail } from '@inteflow/shared';
import { Card, CardHeader } from '@/components/ui/card';
import { useAuth } from '@/contexts/auth-context';
import { formatDate, formatDay } from '@/lib/format';
import { MilestoneProgress } from './project-badges';

export function ProjectOverview({ project }: { project: ProjectDetail }) {
  const { user } = useAuth();
  const details: [string, string][] = [
    ['Owner', project.owner.name],
    ['Start date', formatDay(project.startDate)],
    ['Target date', formatDay(project.targetDate)],
    ['Members', String(project.memberCount)],
    ['Created by', project.createdBy.name],
    ['Created', formatDate(project.createdAt, user?.timezone)],
    ['Last updated', formatDate(project.updatedAt, user?.timezone)],
  ];
  if (project.archivedAt) {
    details.push(['Archived', formatDate(project.archivedAt, user?.timezone)]);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader title="About this project" />
        <div className="px-5 py-4">
          {project.description ? (
            <p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">
              {project.description}
            </p>
          ) : (
            <p className="text-sm text-slate-500">No description.</p>
          )}
          <div className="mt-6 max-w-sm">
            <MilestoneProgress {...project.milestones} />
          </div>
        </div>
      </Card>
      <Card>
        <CardHeader title="Details" />
        <dl className="divide-y divide-border px-5">
          {details.map(([label, value]) => (
            <div
              key={label}
              className="flex justify-between gap-4 py-2.5 text-sm"
            >
              <dt className="text-slate-500">{label}</dt>
              <dd className="text-right font-medium text-navy-900">{value}</dd>
            </div>
          ))}
        </dl>
      </Card>
    </div>
  );
}
