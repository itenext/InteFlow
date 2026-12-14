import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Project } from '../generated/prisma/client.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import type { AuthUser } from '../auth/auth-user.js';

const NOT_FOUND = 'Project not found.';

/**
 * The one place that decides who can see a project.
 *
 * - The Admin sees every project.
 * - A Team Member sees a project only while they are a current member.
 * - Anyone else gets 404, so a private project's existence is not revealed.
 *
 * Changes to projects are Admin-only (enforced with @Roles('ADMIN')).
 */
@Injectable()
export class ProjectAccessService {
  constructor(private readonly prisma: PrismaService) {}

  /** Prisma filter for the projects this user may see. */
  visibleWhere(actor: AuthUser): Prisma.ProjectWhereInput {
    if (actor.role === 'ADMIN') return {};
    return { members: { some: { userId: actor.id, removedAt: null } } };
  }

  /** The project if this user may see it, otherwise 404. */
  async getVisible(actor: AuthUser, projectId: string): Promise<Project> {
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, ...this.visibleWhere(actor) },
    });
    if (!project) throw new NotFoundException(NOT_FOUND);
    return project;
  }

  /**
   * For changes (Admin only, checked by the route): the project must exist
   * and must not be archived. Archived projects are read-only.
   */
  async getEditable(projectId: string): Promise<Project> {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
    });
    if (!project) throw new NotFoundException(NOT_FOUND);
    if (project.archivedAt) {
      throw new BadRequestException(
        'This project is archived. Restore it before making changes.',
      );
    }
    return project;
  }
}
