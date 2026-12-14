import { BadRequestException, Injectable } from '@nestjs/common';
import { isTaskOverdue, type CalendarItem } from '@inteflow/shared';
import { PrismaService } from '../database/prisma.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import { ProjectAccessService } from '../projects/project-access.service.js';
import { fromDbDate, toDbDate } from '../projects/project.mapper.js';
import type { CalendarQuery } from './dto/list-tasks.query.js';
import { OrgClockService } from './org-clock.service.js';
import { taskRef } from './task.mapper.js';

const MAX_DAYS = 62;

/** Task due dates and milestones the user can see, for a date range. */
@Injectable()
export class CalendarService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projects: ProjectAccessService,
    private readonly clock: OrgClockService,
  ) {}

  async items(actor: AuthUser, query: CalendarQuery): Promise<CalendarItem[]> {
    const from = toDbDate(query.from);
    const to = toDbDate(query.to);
    const days = (to.getTime() - from.getTime()) / 86_400_000;
    if (Number.isNaN(days) || days < 0 || days > MAX_DAYS) {
      throw new BadRequestException(
        `Choose a range of up to ${MAX_DAYS} days, "from" first.`,
      );
    }
    const projectWhere = {
      ...this.projects.visibleWhere(actor),
      archivedAt: null,
      ...(query.projectId ? { id: query.projectId } : {}),
    };
    const project = { select: { id: true, key: true, name: true } } as const;
    const [today, tasks, milestones] = await Promise.all([
      this.clock.today(),
      this.prisma.task.findMany({
        where: { dueDate: { gte: from, lte: to }, project: projectWhere },
        include: { project },
        orderBy: [{ dueDate: 'asc' }, { number: 'asc' }],
      }),
      this.prisma.milestone.findMany({
        where: { dueDate: { gte: from, lte: to }, project: projectWhere },
        include: { project },
        orderBy: { dueDate: 'asc' },
      }),
    ]);
    const items: CalendarItem[] = [
      ...milestones.map((m) => ({
        kind: 'milestone' as const,
        id: m.id,
        title: m.title,
        date: fromDbDate(m.dueDate)!,
        project: m.project,
        ref: null,
        status: m.status,
        isOverdue: m.status !== 'COMPLETED' && fromDbDate(m.dueDate)! < today,
      })),
      ...tasks.map((t) => {
        const date = fromDbDate(t.dueDate)!;
        return {
          kind: 'task' as const,
          id: t.id,
          title: t.title,
          date,
          project: t.project,
          ref: taskRef(t),
          status: t.status,
          isOverdue: isTaskOverdue({ status: t.status, dueDate: date }, today),
        };
      }),
    ];
    return items.sort((a, b) => a.date.localeCompare(b.date));
  }
}
