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
  const task =
    typeof meta.ref === 'string' ? `${meta.ref} ${title}`.trim() : 'a task';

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
    case 'task.created':
      return `created task ${task}`;
    case 'task.updated':
      return `updated task ${task}`;
    case 'task.assignees_changed': {
      const added = stringList(meta.added);
      const removed = stringList(meta.removed);
      const parts = [
        ...(added.length ? [`assigned ${joinWords(added)}`] : []),
        ...(removed.length ? [`unassigned ${joinWords(removed)}`] : []),
      ];
      return `${parts.length ? joinWords(parts) : 'changed the assignees'} on ${task}`;
    }
    case 'task.started':
      return `started ${task}`;
    case 'task.submitted':
      return `submitted ${task} for review`;
    case 'task.approved':
      return `approved ${task}`;
    case 'task.changes_requested':
      return `requested changes on ${task}`;
    case 'task.reopened':
      return `reopened ${task}`;
    case 'task.held':
      return `put ${task} on hold`;
    case 'task.resumed':
      return `took ${task} off hold`;
    case 'doc.created':
      return `created the page ${title}`.trim();
    case 'doc.deleted':
      return `deleted the page ${title}`.trim();
    case 'doc.restored':
      return `restored an earlier version of the page ${title}`.trim();
    case 'task.comment_deleted':
      return `deleted a comment on ${task}`;
    case 'task.labels_changed': {
      const added = stringList(meta.added);
      const removed = stringList(meta.removed);
      const parts = [
        ...(added.length ? [`labelled ${task} ${joinWords(added)}`] : []),
        ...(removed.length
          ? [`removed the label ${joinWords(removed)} from ${task}`]
          : []),
      ];
      return parts.length ? joinWords(parts) : `changed the labels on ${task}`;
    }
    case 'task.dependency_added':
      return `marked ${task} as blocked by ${text(meta.blockedByRef, 'another task')}`;
    case 'task.dependency_removed':
      return `removed the link: ${task} blocked by ${text(meta.blockedByRef, 'another task')}`;
    case 'label.created':
      return `added the label ${text(meta.name, '')}`.trim();
    case 'label.updated':
      return `renamed or recoloured the label ${text(meta.name, '')}`.trim();
    case 'label.deleted':
      return `deleted the label ${text(meta.name, '')}`.trim();
    default:
      return row.action;
  }
}

function text(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((v): v is string => typeof v === 'string')
    : [];
}

function joinWords(words: string[]): string {
  if (words.length <= 1) return words.join('');
  return `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
}
