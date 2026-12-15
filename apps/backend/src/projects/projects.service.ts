import { ConflictException, Injectable } from '@nestjs/common';
import type {
  ApiSuccess,
  ProjectDetail,
  ProjectSummary,
} from '@inteflow/shared';
import type { Prisma, Project } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { AuditService } from '../common/audit/audit.service.js';
import { isUniqueViolation } from '../common/prisma-errors.js';
import type { AuthUser } from '../auth/auth-user.js';
import type { CreateProjectDto } from './dto/create-project.dto.js';
import type { ListProjectsQuery } from './dto/list-projects.query.js';
import type { UpdateProjectDto } from './dto/update-project.dto.js';
import { ProjectAccessService } from './project-access.service.js';
import {
  fromDbDate,
  projectInclude,
  toDbDate,
  toProjectDetail,
  toProjectSummary,
} from './project.mapper.js';
import { assertDateOrder, requireActiveUsers } from './project-rules.js';

const KEY_TAKEN = 'A project with this key already exists.';

/** Project fields that the audit trail and activity feed track. */
const TRACKED_FIELDS = [
  'name',
  'description',
  'ownerId',
  'priority',
  'status',
  'startDate',
  'targetDate',
] as const;
type TrackedField = (typeof TRACKED_FIELDS)[number];

@Injectable()
export class ProjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ProjectAccessService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  async list(
    actor: AuthUser,
    query: ListProjectsQuery,
  ): Promise<ApiSuccess<ProjectSummary[]>> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const archived = query.archived ?? 'exclude';
    const where: Prisma.ProjectWhereInput = {
      AND: [
        this.access.visibleWhere(actor),
        archived === 'exclude' ? { archivedAt: null } : {},
        archived === 'only' ? { archivedAt: { not: null } } : {},
        // An archived project's status is ARCHIVED, so a status filter
        // only applies to projects that are not archived.
        query.status && archived !== 'only' ? { status: query.status } : {},
        query.priority ? { priority: query.priority } : {},
        query.search
          ? {
              OR: [
                { name: { contains: query.search, mode: 'insensitive' } },
                { key: { contains: query.search, mode: 'insensitive' } },
              ],
            }
          : {},
      ],
    };
    const [projects, total] = await this.prisma.$transaction([
      this.prisma.project.findMany({
        where,
        include: projectInclude,
        orderBy: orderBy(query),
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.project.count({ where }),
    ]);
    return {
      success: true,
      data: projects.map(toProjectSummary),
      meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    };
  }

  async findOne(actor: AuthUser, id: string): Promise<ProjectDetail> {
    await this.access.getVisible(actor, id);
    return this.detail(actor, id);
  }

  async create(actor: AuthUser, dto: CreateProjectDto): Promise<ProjectDetail> {
    assertDateOrder(dto.startDate, dto.targetDate);
    const extraMemberIds = [...new Set(dto.memberIds ?? [])].filter(
      (id) => id !== dto.ownerId,
    );
    try {
      const project = await this.prisma.$transaction(async (tx) => {
        const users = await requireActiveUsers(tx, [
          dto.ownerId,
          ...extraMemberIds,
        ]);
        const created = await tx.project.create({
          data: {
            key: dto.key,
            name: dto.name,
            description: dto.description ?? null,
            ownerId: dto.ownerId,
            priority: dto.priority ?? 'MEDIUM',
            status: dto.status ?? 'PLANNED',
            startDate: dto.startDate ? toDbDate(dto.startDate) : null,
            targetDate: dto.targetDate ? toDbDate(dto.targetDate) : null,
            createdById: actor.id,
            // Every project has one team conversation (Stage 6).
            conversation: { create: { type: 'PROJECT' } },
            // The owner is always a member.
            members: {
              create: [dto.ownerId, ...extraMemberIds].map((userId) => ({
                userId,
                addedById: actor.id,
              })),
            },
          },
        });
        await this.audit.record(
          {
            actorId: actor.id,
            action: 'project.created',
            entityType: 'project',
            entityId: created.id,
            projectId: created.id,
            after: auditView(created),
          },
          tx,
        );
        for (const userId of [dto.ownerId, ...extraMemberIds]) {
          await this.audit.record(
            {
              actorId: actor.id,
              action: 'project.member_added',
              entityType: 'project_member',
              entityId: userId,
              projectId: created.id,
              metadata: { name: users.get(userId)!.name },
            },
            tx,
          );
        }
        return created;
      });
      await this.notifications.notify({
        userIds: [dto.ownerId, ...extraMemberIds],
        type: 'PROJECT_MEMBER_ADDED',
        entityType: 'PROJECT',
        entityId: project.id,
        title: `${actor.name} added you to the project ${project.name}`,
        actorId: actor.id,
      });
      return this.detail(actor, project.id);
    } catch (error) {
      if (isUniqueViolation(error, 'key')) {
        throw new ConflictException(KEY_TAKEN);
      }
      throw error;
    }
  }

  async update(
    actor: AuthUser,
    id: string,
    dto: UpdateProjectDto,
  ): Promise<ProjectDetail> {
    const before = await this.access.getEditable(id);
    const next = {
      name: dto.name ?? before.name,
      description:
        dto.description === undefined ? before.description : dto.description,
      ownerId: dto.ownerId ?? before.ownerId,
      priority: dto.priority ?? before.priority,
      status: dto.status ?? before.status,
      startDate:
        dto.startDate === undefined
          ? fromDbDate(before.startDate)
          : dto.startDate,
      targetDate:
        dto.targetDate === undefined
          ? fromDbDate(before.targetDate)
          : dto.targetDate,
    };
    assertDateOrder(next.startDate, next.targetDate);

    const current = auditView(before) as Record<TrackedField, unknown>;
    const changed = TRACKED_FIELDS.filter(
      (field) => (next[field] ?? null) !== (current[field] ?? null),
    );
    if (changed.length === 0) {
      return this.detail(actor, id);
    }

    await this.prisma.$transaction(async (tx) => {
      let ownerName: string | undefined;
      if (changed.includes('ownerId')) {
        const users = await requireActiveUsers(tx, [next.ownerId]);
        ownerName = users.get(next.ownerId)!.name;
        await this.ensureMember(tx, actor, id, next.ownerId, ownerName);
      }
      const saved = await tx.project.update({
        where: { id },
        data: {
          name: next.name,
          description: next.description,
          ownerId: next.ownerId,
          priority: next.priority,
          status: next.status,
          startDate: next.startDate ? toDbDate(next.startDate) : null,
          targetDate: next.targetDate ? toDbDate(next.targetDate) : null,
        },
      });
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'project.updated',
          entityType: 'project',
          entityId: id,
          projectId: id,
          before: pick(auditView(before), changed),
          after: pick(auditView(saved), changed),
          metadata: { fields: changed, ...(ownerName ? { ownerName } : {}) },
        },
        tx,
      );
    });
    return this.detail(actor, id);
  }

  /** Archived projects are hidden from lists by default and read-only. */
  async archive(actor: AuthUser, id: string): Promise<ProjectDetail> {
    const project = await this.access.getVisible(actor, id);
    if (!project.archivedAt) {
      await this.prisma.$transaction(async (tx) => {
        await tx.project.update({
          where: { id },
          data: {
            status: 'ARCHIVED',
            statusBeforeArchive: project.status,
            archivedAt: new Date(),
          },
        });
        await this.audit.record(
          {
            actorId: actor.id,
            action: 'project.archived',
            entityType: 'project',
            entityId: id,
            projectId: id,
            before: { status: project.status },
          },
          tx,
        );
      });
    }
    return this.detail(actor, id);
  }

  /** Restores the status the project had before it was archived. */
  async unarchive(actor: AuthUser, id: string): Promise<ProjectDetail> {
    const project = await this.access.getVisible(actor, id);
    if (project.archivedAt) {
      const status = project.statusBeforeArchive ?? 'PLANNED';
      await this.prisma.$transaction(async (tx) => {
        await tx.project.update({
          where: { id },
          data: { status, statusBeforeArchive: null, archivedAt: null },
        });
        await this.audit.record(
          {
            actorId: actor.id,
            action: 'project.unarchived',
            entityType: 'project',
            entityId: id,
            projectId: id,
            after: { status },
          },
          tx,
        );
      });
    }
    return this.detail(actor, id);
  }

  /** Adds the user as a current member unless they already are one. */
  private async ensureMember(
    tx: Prisma.TransactionClient,
    actor: AuthUser,
    projectId: string,
    userId: string,
    name: string,
  ): Promise<void> {
    const existing = await tx.projectMember.findFirst({
      where: { projectId, userId, removedAt: null },
    });
    if (existing) return;
    await tx.projectMember.create({
      data: { projectId, userId, addedById: actor.id },
    });
    await this.audit.record(
      {
        actorId: actor.id,
        action: 'project.member_added',
        entityType: 'project_member',
        entityId: userId,
        projectId,
        metadata: { name },
      },
      tx,
    );
  }

  private async detail(actor: AuthUser, id: string): Promise<ProjectDetail> {
    const project = await this.prisma.project.findUniqueOrThrow({
      where: { id },
      include: projectInclude,
    });
    return toProjectDetail(project, actor.role === 'ADMIN');
  }
}

function orderBy(
  query: ListProjectsQuery,
): Prisma.ProjectOrderByWithRelationInput[] {
  const sort = query.sort ?? 'updated';
  const defaults = {
    updated: 'desc',
    name: 'asc',
    targetDate: 'asc',
    priority: 'desc',
    created: 'desc',
  } as const;
  const order = query.order ?? defaults[sort];
  const tieBreak = [{ name: 'asc' as const }, { id: 'asc' as const }];
  switch (sort) {
    case 'name':
      return [{ name: order }, { id: 'asc' }];
    case 'targetDate':
      return [{ targetDate: { sort: order, nulls: 'last' } }, ...tieBreak];
    case 'priority':
      return [{ priority: order }, ...tieBreak];
    case 'created':
      return [{ createdAt: order }, { id: 'asc' }];
    default:
      return [{ updatedAt: order }, { id: 'asc' }];
  }
}

/** Project fields kept in the audit trail. */
function auditView(project: Project): Record<TrackedField, string | null> {
  return {
    name: project.name,
    description: project.description,
    ownerId: project.ownerId,
    priority: project.priority,
    status: project.status,
    startDate: fromDbDate(project.startDate),
    targetDate: fromDbDate(project.targetDate),
  };
}

function pick(
  view: Record<TrackedField, string | null>,
  fields: TrackedField[],
): Prisma.InputJsonValue {
  return Object.fromEntries(fields.map((f) => [f, view[f]]));
}
