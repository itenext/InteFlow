import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { MilestoneView } from '@inteflow/shared';
import type { Milestone, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import { AuditService } from '../common/audit/audit.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import type {
  CreateMilestoneDto,
  UpdateMilestoneDto,
} from './dto/milestone.dto.js';
import { ProjectAccessService } from './project-access.service.js';
import { fromDbDate, toDbDate, toMilestoneView } from './project.mapper.js';

@Injectable()
export class MilestonesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ProjectAccessService,
    private readonly audit: AuditService,
  ) {}

  /** Ordered by due date; milestones without one come last. */
  async list(actor: AuthUser, projectId: string): Promise<MilestoneView[]> {
    await this.access.getVisible(actor, projectId);
    const milestones = await this.prisma.milestone.findMany({
      where: { projectId },
      orderBy: [
        { dueDate: { sort: 'asc', nulls: 'last' } },
        { createdAt: 'asc' },
      ],
    });
    return milestones.map(toMilestoneView);
  }

  async create(
    actor: AuthUser,
    projectId: string,
    dto: CreateMilestoneDto,
  ): Promise<MilestoneView> {
    await this.access.getEditable(projectId);
    const status = dto.status ?? 'PLANNED';
    const milestone = await this.prisma.$transaction(async (tx) => {
      const created = await tx.milestone.create({
        data: {
          projectId,
          title: dto.title,
          description: dto.description ?? null,
          dueDate: dto.dueDate ? toDbDate(dto.dueDate) : null,
          status,
          completedAt: status === 'COMPLETED' ? new Date() : null,
          createdById: actor.id,
        },
      });
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'milestone.created',
          entityType: 'milestone',
          entityId: created.id,
          projectId,
          after: auditView(created),
          metadata: { title: created.title },
        },
        tx,
      );
      return created;
    });
    return toMilestoneView(milestone);
  }

  async update(
    actor: AuthUser,
    projectId: string,
    milestoneId: string,
    dto: UpdateMilestoneDto,
  ): Promise<MilestoneView> {
    await this.access.getEditable(projectId);
    const before = await this.getOrThrow(projectId, milestoneId);
    const status = dto.status ?? before.status;
    const completedAt =
      status === 'COMPLETED' ? (before.completedAt ?? new Date()) : null;
    const milestone = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.milestone.update({
        where: { id: milestoneId },
        data: {
          title: dto.title,
          description: dto.description,
          dueDate:
            dto.dueDate === undefined
              ? undefined
              : dto.dueDate
                ? toDbDate(dto.dueDate)
                : null,
          status,
          completedAt,
        },
      });
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'milestone.updated',
          entityType: 'milestone',
          entityId: milestoneId,
          projectId,
          before: auditView(before),
          after: auditView(saved),
          metadata: {
            title: saved.title,
            ...(before.status !== saved.status ? { status: saved.status } : {}),
          },
        },
        tx,
      );
      return saved;
    });
    return toMilestoneView(milestone);
  }

  async remove(
    actor: AuthUser,
    projectId: string,
    milestoneId: string,
  ): Promise<void> {
    await this.access.getEditable(projectId);
    const milestone = await this.getOrThrow(projectId, milestoneId);
    const linked = await this.prisma.task.count({ where: { milestoneId } });
    if (linked > 0) {
      throw new BadRequestException(
        `${linked} task${linked === 1 ? ' is' : 's are'} linked to this milestone. Move ${linked === 1 ? 'it' : 'them'} to another milestone first.`,
      );
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.milestone.delete({ where: { id: milestoneId } });
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'milestone.deleted',
          entityType: 'milestone',
          entityId: milestoneId,
          projectId,
          before: auditView(milestone),
          metadata: { title: milestone.title },
        },
        tx,
      );
    });
  }

  private async getOrThrow(
    projectId: string,
    milestoneId: string,
  ): Promise<Milestone> {
    const milestone = await this.prisma.milestone.findFirst({
      where: { id: milestoneId, projectId },
    });
    if (!milestone) throw new NotFoundException('Milestone not found.');
    return milestone;
  }
}

function auditView(milestone: Milestone): Prisma.InputJsonValue {
  return {
    title: milestone.title,
    description: milestone.description,
    dueDate: fromDbDate(milestone.dueDate),
    status: milestone.status,
  };
}
