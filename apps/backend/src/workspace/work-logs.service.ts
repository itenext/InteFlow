import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  WORK_LOG_EDIT_WINDOW_DAYS,
  type ApiSuccess,
  type UserRef,
  type WorkLogTotal,
  type WorkLogView,
} from '@inteflow/shared';
import type { Prisma, WorkLog } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import { AuditService } from '../common/audit/audit.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import { ProjectAccessService } from '../projects/project-access.service.js';
import {
  fromDbDate,
  toDbDate,
  userRefSelect,
} from '../projects/project.mapper.js';
import { addDays, OrgClockService } from '../tasks/org-clock.service.js';
import { taskRef } from '../tasks/task.mapper.js';
import type {
  CreateWorkLogDto,
  ListWorkLogsQuery,
  TotalsQuery,
  UpdateWorkLogDto,
} from './dto/work-log.dto.js';

const DAY_MINUTES = 1440;
const MAX_REPORT_DAYS = 92;

const include = {
  user: userRefSelect,
  project: { select: { id: true, key: true, name: true } },
  task: {
    select: {
      id: true,
      number: true,
      title: true,
      project: { select: { key: true } },
    },
  },
} satisfies Prisma.WorkLogInclude;
type WorkLogRow = Prisma.WorkLogGetPayload<{ include: typeof include }>;

/**
 * Daily work logs. Everyone logs only their own work (the user comes from
 * the session), for today or the previous 7 days, on projects they belong
 * to. The Admin reads everyone's logs. Logging never changes a task.
 */
@Injectable()
export class WorkLogsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projects: ProjectAccessService,
    private readonly audit: AuditService,
    private readonly clock: OrgClockService,
  ) {}

  async list(
    actor: AuthUser,
    query: ListWorkLogsQuery,
  ): Promise<ApiSuccess<WorkLogView[]>> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 30;
    const where: Prisma.WorkLogWhereInput = {
      // Team Members only ever see their own logs.
      userId: actor.role === 'ADMIN' ? query.userId : actor.id,
      projectId: query.projectId,
      workDate: {
        ...(query.from ? { gte: toDbDate(query.from) } : {}),
        ...(query.to ? { lte: toDbDate(query.to) } : {}),
      },
    };
    const [rows, total, today] = await Promise.all([
      this.prisma.workLog.findMany({
        where,
        include,
        orderBy: [{ workDate: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.workLog.count({ where }),
      this.clock.today(),
    ]);
    return {
      success: true,
      data: rows.map((r) => this.view(actor, r, today)),
      meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    };
  }

  async create(actor: AuthUser, dto: CreateWorkLogDto): Promise<WorkLogView> {
    const today = await this.clock.today();
    assertInWindow(dto.workDate, today);
    await this.checkProjectAndTask(actor, dto.projectId, dto.taskId);
    const created = await this.prisma.$transaction(async (tx) => {
      await assertDailyLimit(tx, actor.id, dto.workDate, dto.minutesSpent);
      return tx.workLog.create({
        data: {
          userId: actor.id,
          workDate: toDbDate(dto.workDate),
          projectId: dto.projectId,
          taskId: dto.taskId ?? null,
          summary: dto.summary,
          completed: dto.completed ?? null,
          nextSteps: dto.nextSteps ?? null,
          blockers: dto.blockers ?? null,
          minutesSpent: dto.minutesSpent,
        },
        include,
      });
    });
    return this.view(actor, created, today);
  }

  async update(
    actor: AuthUser,
    id: string,
    dto: UpdateWorkLogDto,
  ): Promise<WorkLogView> {
    const today = await this.clock.today();
    const log = await this.getOwn(actor, id, today);
    const workDate = dto.workDate ?? fromDbDate(log.workDate)!;
    assertInWindow(workDate, today);
    const projectId = dto.projectId ?? log.projectId;
    const taskId = dto.taskId === undefined ? log.taskId : dto.taskId;
    if (dto.projectId !== undefined || dto.taskId !== undefined) {
      await this.checkProjectAndTask(actor, projectId, taskId);
    }
    const saved = await this.prisma.$transaction(async (tx) => {
      await assertDailyLimit(
        tx,
        actor.id,
        workDate,
        dto.minutesSpent ?? log.minutesSpent,
        id,
      );
      return tx.workLog.update({
        where: { id },
        data: {
          workDate: toDbDate(workDate),
          projectId,
          taskId,
          summary: dto.summary,
          completed: dto.completed,
          nextSteps: dto.nextSteps,
          blockers: dto.blockers,
          minutesSpent: dto.minutesSpent,
        },
        include,
      });
    });
    return this.view(actor, saved, today);
  }

  async remove(actor: AuthUser, id: string): Promise<void> {
    const today = await this.clock.today();
    const log = await this.getOwn(actor, id, today);
    await this.prisma.$transaction(async (tx) => {
      await tx.workLog.delete({ where: { id } });
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'work_log.deleted',
          entityType: 'work_log',
          entityId: id,
          before: {
            workDate: fromDbDate(log.workDate),
            projectId: log.projectId,
            taskId: log.taskId,
            summary: log.summary,
            minutesSpent: log.minutesSpent,
          },
        },
        tx,
      );
    });
  }

  /**
   * Admin Work Reports: time per person for a period. Every active Team
   * Member is listed, including people who logged nothing.
   */
  async totals(query: TotalsQuery): Promise<WorkLogTotal[]> {
    const days =
      (toDbDate(query.to).getTime() - toDbDate(query.from).getTime()) /
      86_400_000;
    if (days < 0 || days > MAX_REPORT_DAYS) {
      throw new BadRequestException(
        `Choose a period of up to ${MAX_REPORT_DAYS} days, "from" first.`,
      );
    }
    const where: Prisma.WorkLogWhereInput = {
      workDate: { gte: toDbDate(query.from), lte: toDbDate(query.to) },
      ...(query.projectId ? { projectId: query.projectId } : {}),
    };
    const [rows, members] = await Promise.all([
      this.prisma.workLog.findMany({
        where,
        select: {
          userId: true,
          workDate: true,
          minutesSpent: true,
          blockers: true,
        },
      }),
      this.prisma.user.findMany({
        where: { isActive: true, role: 'MEMBER' },
        select: { id: true, name: true, role: true },
      }),
    ]);
    const people = new Map<string, UserRef>(members.map((m) => [m.id, m]));
    const missing = [...new Set(rows.map((r) => r.userId))].filter(
      (id) => !people.has(id),
    );
    if (missing.length > 0) {
      const others = await this.prisma.user.findMany({
        where: { id: { in: missing } },
        select: { id: true, name: true, role: true },
      });
      for (const o of others) people.set(o.id, o);
    }
    const totals = new Map<string, WorkLogTotal & { dates: Set<string> }>();
    for (const user of people.values()) {
      totals.set(user.id, {
        user,
        minutes: 0,
        entries: 0,
        days: 0,
        blockers: 0,
        dates: new Set(),
      });
    }
    for (const r of rows) {
      const t = totals.get(r.userId)!;
      t.minutes += r.minutesSpent;
      t.entries += 1;
      t.dates.add(fromDbDate(r.workDate)!);
      if (r.blockers) t.blockers += 1;
    }
    return [...totals.values()]
      .map(({ dates, ...t }) => ({ ...t, days: dates.size }))
      .sort(
        (a, b) =>
          b.minutes - a.minutes || a.user.name.localeCompare(b.user.name),
      );
  }

  private async checkProjectAndTask(
    actor: AuthUser,
    projectId: string,
    taskId: string | null | undefined,
  ): Promise<void> {
    let project;
    try {
      project = await this.projects.getVisible(actor, projectId);
    } catch {
      throw new BadRequestException(
        'You can only log work on projects you belong to.',
      );
    }
    if (project.archivedAt) {
      throw new BadRequestException('This project is archived.');
    }
    if (taskId) {
      const task = await this.prisma.task.findFirst({
        where: { id: taskId, projectId },
        select: { id: true },
      });
      if (!task) {
        throw new BadRequestException('Choose a task from the same project.');
      }
    }
  }

  private async getOwn(
    actor: AuthUser,
    id: string,
    today: string,
  ): Promise<WorkLog> {
    const log = await this.prisma.workLog.findUnique({ where: { id } });
    if (!log || (log.userId !== actor.id && actor.role !== 'ADMIN')) {
      throw new NotFoundException('Work log not found.');
    }
    if (log.userId !== actor.id) {
      throw new ForbiddenException('You can only change your own work logs.');
    }
    if (!inWindow(fromDbDate(log.workDate)!, today)) {
      throw new BadRequestException(
        `Work logs can only be changed for ${WORK_LOG_EDIT_WINDOW_DAYS} days.`,
      );
    }
    return log;
  }

  private view(actor: AuthUser, r: WorkLogRow, today: string): WorkLogView {
    const workDate = fromDbDate(r.workDate)!;
    return {
      id: r.id,
      user: r.user as UserRef,
      workDate,
      project: r.project,
      task: r.task
        ? { id: r.task.id, ref: taskRef(r.task), title: r.task.title }
        : null,
      summary: r.summary,
      completed: r.completed,
      nextSteps: r.nextSteps,
      blockers: r.blockers,
      minutesSpent: r.minutesSpent,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
      canEdit: r.userId === actor.id && inWindow(workDate, today),
    };
  }
}

function inWindow(date: string, today: string): boolean {
  return date <= today && date >= addDays(today, -WORK_LOG_EDIT_WINDOW_DAYS);
}

function assertInWindow(date: string, today: string): void {
  if (date > today) {
    throw new BadRequestException('You cannot log work for a future date.');
  }
  if (!inWindow(date, today)) {
    throw new BadRequestException(
      `Work can be logged for today and the previous ${WORK_LOG_EDIT_WINDOW_DAYS} days.`,
    );
  }
}

/** A person cannot log more than 24 hours on one day. */
async function assertDailyLimit(
  tx: Prisma.TransactionClient,
  userId: string,
  date: string,
  minutes: number,
  excludeId?: string,
): Promise<void> {
  // Serialise a person's logs for that day so two requests cannot both pass.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${userId}:${date}`}))`;
  const { _sum } = await tx.workLog.aggregate({
    where: {
      userId,
      workDate: toDbDate(date),
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
    _sum: { minutesSpent: true },
  });
  if ((_sum.minutesSpent ?? 0) + minutes > DAY_MINUTES) {
    throw new BadRequestException('More than 24 hours logged for this day.');
  }
}
