import { Injectable } from '@nestjs/common';
import {
  MILESTONE_STATUS_LABELS,
  PRIORITY_LABELS,
  PROJECT_STATUS_LABELS,
  type ActivityEntry,
  type ApiSuccess,
  type MilestoneStatus,
  type Priority,
  type ProjectStatus,
  type UserRef,
} from '@inteflow/shared';
import type { ActivityLog } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import { ProjectAccessService } from './project-access.service.js';
import { userRefSelect } from './project.mapper.js';

/** Read-only feed of what happened in a project, newest first. */
@Injectable()
export class ProjectActivityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ProjectAccessService,
  ) {}

  async list(
    actor: AuthUser,
    projectId: string,
    page = 1,
    pageSize = 30,
  ): Promise<ApiSuccess<ActivityEntry[]>> {
    await this.access.getVisible(actor, projectId);
    const where = { projectId };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.activityLog.findMany({
        where,
        include: { actor: userRefSelect },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.activityLog.count({ where }),
    ]);
    return {
      success: true,
      data: rows.map((row) => ({
        id: row.id,
        action: row.action,
        entityType: row.entityType,
        entityId: row.entityId,
        actor: (row.actor as UserRef | null) ?? null,
        summary: describe(row),
        createdAt: row.createdAt.toISOString(),
      })),
      meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    };
  }
}

type Json = Record<string, unknown>;
const asObject = (value: unknown): Json =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Json)
    : {};

const FIELD_LABELS: Record<string, string> = {
  name: 'name',
  description: 'description',
  priority: 'priority',
  startDate: 'start date',
  targetDate: 'target date',
};

/** Turns an audit row into a short sentence, e.g. "added Priya Sharma". */
export function describe(
  row: Pick<ActivityLog, 'action' | 'before' | 'after' | 'metadata'>,
): string {
  const meta = asObject(row.metadata);
  const after = asObject(row.after);
  const name = typeof meta.name === 'string' ? meta.name : 'a member';
  const title = typeof meta.title === 'string' ? `"${meta.title}"` : '';

  switch (row.action) {
    case 'project.created':
      return 'created the project';
    case 'project.archived':
      return 'archived the project';
    case 'project.unarchived':
      return 'restored the project from the archive';
    case 'project.member_added':
      return `added ${name}`;
    case 'project.member_removed':
      return `removed ${name}`;
    case 'project.updated': {
      const fields = Array.isArray(meta.fields)
        ? (meta.fields as string[])
        : [];
      const parts: string[] = [];
      if (fields.includes('status')) {
        const status = after.status as ProjectStatus;
        parts.push(
          `changed the status to ${PROJECT_STATUS_LABELS[status] ?? status}`,
        );
      }
      if (fields.includes('priority')) {
        const priority = after.priority as Priority;
        parts.push(
          `set the priority to ${PRIORITY_LABELS[priority] ?? priority}`,
        );
      }
      if (fields.includes('ownerId')) {
        const owner =
          typeof meta.ownerName === 'string' ? meta.ownerName : 'someone';
        parts.push(`made ${owner} the owner`);
      }
      const others = fields
        .filter((f) => !['status', 'priority', 'ownerId'].includes(f))
        .map((f) => FIELD_LABELS[f] ?? f);
      if (others.length > 0) {
        parts.push(`updated the ${joinWords(others)}`);
      }
      return parts.length > 0 ? joinWords(parts) : 'updated the project';
    }
    case 'milestone.created':
      return `added the milestone ${title}`.trim();
    case 'milestone.deleted':
      return `deleted the milestone ${title}`.trim();
    case 'milestone.updated': {
      const status = meta.status as MilestoneStatus | undefined;
      if (status === 'COMPLETED') return `completed the milestone ${title}`;
      if (status) {
        return `moved the milestone ${title} to ${MILESTONE_STATUS_LABELS[status] ?? status}`;
      }
      return `updated the milestone ${title}`.trim();
    }
    default:
      return row.action;
  }
}

function joinWords(words: string[]): string {
  if (words.length <= 1) return words.join('');
  return `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
}
