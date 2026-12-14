import type {
  MilestoneView,
  ProjectDetail,
  ProjectSummary,
  UserRef,
} from '@inteflow/shared';
import type { Milestone, Prisma } from '../generated/prisma/client.js';

/** "YYYY-MM-DD" (validated) to the Date Prisma stores in a DATE column. */
export function toDbDate(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

/** A DATE column back to "YYYY-MM-DD". */
export function fromDbDate(value: Date | null): string | null {
  return value ? value.toISOString().slice(0, 10) : null;
}

export const userRefSelect = {
  select: { id: true, name: true, role: true },
} as const;

/** What a project list or detail query loads. */
export const projectInclude = {
  owner: userRefSelect,
  createdBy: userRefSelect,
  _count: { select: { members: { where: { removedAt: null } } } },
  milestones: { select: { status: true } },
} satisfies Prisma.ProjectInclude;

export type ProjectWithRelations = Prisma.ProjectGetPayload<{
  include: typeof projectInclude;
}>;

export function toProjectSummary(
  project: ProjectWithRelations,
): ProjectSummary {
  return {
    id: project.id,
    key: project.key,
    name: project.name,
    description: project.description,
    status: project.status,
    priority: project.priority,
    startDate: fromDbDate(project.startDate),
    targetDate: fromDbDate(project.targetDate),
    owner: project.owner as UserRef,
    memberCount: project._count.members,
    milestones: {
      total: project.milestones.length,
      completed: project.milestones.filter((m) => m.status === 'COMPLETED')
        .length,
    },
    archivedAt: project.archivedAt?.toISOString() ?? null,
    createdAt: project.createdAt.toISOString(),
    updatedAt: project.updatedAt.toISOString(),
  };
}

export function toProjectDetail(
  project: ProjectWithRelations,
  canManage: boolean,
): ProjectDetail {
  return {
    ...toProjectSummary(project),
    createdBy: project.createdBy as UserRef,
    canManage,
  };
}

export function toMilestoneView(milestone: Milestone): MilestoneView {
  return {
    id: milestone.id,
    projectId: milestone.projectId,
    title: milestone.title,
    description: milestone.description,
    dueDate: fromDbDate(milestone.dueDate),
    status: milestone.status,
    completedAt: milestone.completedAt?.toISOString() ?? null,
    createdAt: milestone.createdAt.toISOString(),
    updatedAt: milestone.updatedAt.toISOString(),
  };
}
