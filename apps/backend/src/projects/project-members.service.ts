import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { ProjectMemberView } from '@inteflow/shared';
import { PrismaService } from '../database/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { AuditService } from '../common/audit/audit.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import { ProjectAccessService } from './project-access.service.js';
import { requireActiveUsers } from './project-rules.js';

@Injectable()
export class ProjectMembersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ProjectAccessService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Current members, owner first. Emails are shown to the Admin only. */
  async list(actor: AuthUser, projectId: string): Promise<ProjectMemberView[]> {
    const project = await this.access.getVisible(actor, projectId);
    const rows = await this.prisma.projectMember.findMany({
      where: { projectId, removedAt: null },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            role: true,
            email: true,
            isActive: true,
          },
        },
      },
      orderBy: { user: { name: 'asc' } },
    });
    const isAdmin = actor.role === 'ADMIN';
    return rows
      .map((row) => ({
        id: row.user.id,
        name: row.user.name,
        role: row.user.role,
        ...(isAdmin ? { email: row.user.email } : {}),
        isActive: row.user.isActive,
        isOwner: row.user.id === project.ownerId,
        addedAt: row.addedAt.toISOString(),
      }))
      .sort((a, b) => Number(b.isOwner) - Number(a.isOwner));
  }

  /** Adds active users. People who are already members are skipped. */
  async add(
    actor: AuthUser,
    projectId: string,
    userIds: string[],
  ): Promise<ProjectMemberView[]> {
    const project = await this.access.getEditable(projectId);
    const added: string[] = [];
    await this.prisma.$transaction(async (tx) => {
      const users = await requireActiveUsers(tx, userIds);
      const current = await tx.projectMember.findMany({
        where: {
          projectId,
          userId: { in: [...users.keys()] },
          removedAt: null,
        },
        select: { userId: true },
      });
      const already = new Set(current.map((m) => m.userId));
      for (const user of users.values()) {
        if (already.has(user.id)) continue;
        await tx.projectMember.create({
          data: { projectId, userId: user.id, addedById: actor.id },
        });
        added.push(user.id);
        await this.audit.record(
          {
            actorId: actor.id,
            action: 'project.member_added',
            entityType: 'project_member',
            entityId: user.id,
            projectId,
            metadata: { name: user.name },
          },
          tx,
        );
      }
    });
    await this.notifications.notify({
      userIds: added,
      type: 'PROJECT_MEMBER_ADDED',
      entityType: 'PROJECT',
      entityId: projectId,
      title: `${actor.name} added you to the project ${project.name}`,
      actorId: actor.id,
    });
    return this.list(actor, projectId);
  }

  /** Ends a membership. The row is kept as history. */
  async remove(
    actor: AuthUser,
    projectId: string,
    userId: string,
  ): Promise<ProjectMemberView[]> {
    const project = await this.access.getEditable(projectId);
    if (project.ownerId === userId) {
      throw new BadRequestException(
        'The project owner cannot be removed. Choose a new owner first.',
      );
    }
    const openTasks = await this.prisma.task.count({
      where: {
        projectId,
        status: { not: 'COMPLETED' },
        assignees: { some: { userId } },
      },
    });
    if (openTasks > 0) {
      throw new BadRequestException(
        `This person is assigned to ${openTasks} open task${openTasks === 1 ? '' : 's'} in this project. Reassign ${openTasks === 1 ? 'it' : 'them'} first.`,
      );
    }
    const membership = await this.prisma.projectMember.findFirst({
      where: { projectId, userId, removedAt: null },
      include: { user: { select: { name: true } } },
    });
    if (!membership) {
      throw new NotFoundException(
        'This person is not a member of the project.',
      );
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.projectMember.update({
        where: { id: membership.id },
        data: { removedAt: new Date(), removedById: actor.id },
      });
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'project.member_removed',
          entityType: 'project_member',
          entityId: userId,
          projectId,
          metadata: { name: membership.user.name },
        },
        tx,
      );
    });
    return this.list(actor, projectId);
  }
}
