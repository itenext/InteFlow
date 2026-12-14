import { Injectable } from '@nestjs/common';
import type { DashboardSummary } from '@inteflow/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import { ProjectAccessService } from '../projects/project-access.service.js';
import { toDbDate } from '../projects/project.mapper.js';
import { addDays, OrgClockService } from '../tasks/org-clock.service.js';

/**
 * Dashboard numbers, all counted from the database. The Admin sees the
 * whole organisation (each task counted once, however many assignees);
 * a Team Member sees the tasks assigned to them.
 */
@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projects: ProjectAccessService,
    private readonly clock: OrgClockService,
  ) {}

  async summary(actor: AuthUser): Promise<DashboardSummary> {
    const today = await this.clock.today();
    const weekStart = mondayOf(today);
    const weekEnd = addDays(weekStart, 6);
    const isAdmin = actor.role === 'ADMIN';

    // Tasks in active (not archived) projects; for members, their own.
    const scope: Prisma.TaskWhereInput = {
      project: { archivedAt: null },
      ...(isAdmin ? {} : { assignees: { some: { userId: actor.id } } }),
    };
    const open = { ...scope, status: { not: 'COMPLETED' as const } };
    const count = (where: Prisma.TaskWhereInput) =>
      this.prisma.task.count({ where });

    const [
      openCount,
      inReview,
      revisionRequired,
      overdue,
      dueThisWeek,
      completedThisWeek,
      activeProjects,
      logged,
    ] = await Promise.all([
      count(open),
      count({ ...scope, status: 'IN_REVIEW' }),
      count({ ...scope, status: 'REVISION_REQUIRED' }),
      count({ ...open, dueDate: { lt: toDbDate(today) } }),
      count({
        ...open,
        dueDate: { gte: toDbDate(today), lte: toDbDate(weekEnd) },
      }),
      count({
        ...scope,
        status: 'COMPLETED',
        completedAt: { gte: new Date(`${weekStart}T00:00:00Z`) },
      }),
      this.prisma.project.count({
        where: {
          ...this.projects.visibleWhere(actor),
          archivedAt: null,
          status: { in: ['PLANNED', 'ACTIVE', 'ON_HOLD'] },
        },
      }),
      this.prisma.workLog.aggregate({
        where: {
          workDate: toDbDate(today),
          ...(isAdmin ? {} : { userId: actor.id }),
        },
        _sum: { minutesSpent: true },
      }),
    ]);

    return {
      role: actor.role,
      today,
      tasks: {
        open: openCount,
        inReview,
        revisionRequired,
        overdue,
        dueThisWeek,
        completedThisWeek,
      },
      activeProjects,
      minutesLoggedToday: logged._sum.minutesSpent ?? 0,
    };
  }
}

/** The Monday of the week containing `date` ("YYYY-MM-DD"). */
export function mondayOf(date: string): string {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return addDays(date, -((day + 6) % 7));
}
