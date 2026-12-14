import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import { ProjectAccessService } from '../projects/project-access.service.js';
import { taskDetailInclude, type TaskWithDetail } from './task.mapper.js';

/**
 * Who can see a task: the Admin, and current members of its project.
 * Anyone else gets 404. What they may *do* is decided by the state machine.
 */
@Injectable()
export class TaskAccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projects: ProjectAccessService,
  ) {}

  visibleWhere(actor: AuthUser): Prisma.TaskWhereInput {
    if (actor.role === 'ADMIN') return {};
    return { project: this.projects.visibleWhere(actor) };
  }

  async getVisible(actor: AuthUser, taskId: string): Promise<TaskWithDetail> {
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, ...this.visibleWhere(actor) },
      include: taskDetailInclude,
    });
    if (!task) throw new NotFoundException('Task not found.');
    return task;
  }

  isAssignee(actor: AuthUser, task: { assignees: { userId: string }[] }) {
    return task.assignees.some((a) => a.userId === actor.id);
  }
}
