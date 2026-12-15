import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  isTaskOverdue,
  MAX_REPORT_DAYS,
  type MyActivityItem,
  type MyActivityKind,
  type Priority,
  type ProjectProgressRow,
  type ProjectStatus,
  type ReportsOverview,
  type ReportTaskRow,
  type TaskStatus,
  type TrendPoint,
  type UserRef,
  type WorkLogReport,
  type WorkloadRow,
} from '@inteflow/shared';
import type { Prisma } from '../generated/prisma/client.js';
import type { AuthUser } from '../auth/auth-user.js';
import { PrismaService } from '../database/prisma.service.js';
import { describe } from '../projects/project-activity.service.js';
import {
  fromDbDate,
  toDbDate,
  userRefSelect,
} from '../projects/project.mapper.js';
import {
  addDays,
  dayInTimezone,
  OrgClockService,
  startOfDay,
} from '../tasks/org-clock.service.js';
import { taskRef } from '../tasks/task.mapper.js';
import { mondayOf } from '../workspace/dashboard.service.js';
import type {
  MyActivityQuery,
  MyTasksQuery,
  PeriodQuery,
  TaskReportQuery,
  WorkLogReportQuery,
} from './dto/reports.query.js';

/** Organisation "now": today's date and the timezone it is in. */
export interface Clock {
  today: string;
  timezone: string;
}

export interface Period {
  from: string;
  to: string;
}

/** Most rows a CSV export holds. */
export const CSV_ROW_LIMIT = 5000;
/** Most entries in one activity history. */
const ACTIVITY_LIMIT = 300;

const PROJECT_STATUSES: ProjectStatus[] = [
  'PLANNED',
  'ACTIVE',
  'ON_HOLD',
  'COMPLETED',
  'ARCHIVED',
];
const TASK_STATUSES: TaskStatus[] = [
  'TODO',
  'IN_PROGRESS',
  'ON_HOLD',
  'IN_REVIEW',
  'REVISION_REQUIRED',
  'COMPLETED',
];
const PRIORITIES: Priority[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

const reportTaskInclude = {
  project: { select: { id: true, key: true, name: true } },
  assignees: {
    select: { user: userRefSelect },
    orderBy: { assignedAt: 'asc' },
  },
} satisfies Prisma.TaskInclude;

type ReportTask = Prisma.TaskGetPayload<{ include: typeof reportTaskInclude }>;

function toReportRow(task: ReportTask, today: string): ReportTaskRow {
  const dueDate = fromDbDate(task.dueDate);
  return {
    id: task.id,
    ref: taskRef(task),
    title: task.title,
    project: task.project,
    status: task.status,
    priority: task.priority,
    assignees: task.assignees.map((a) => a.user as UserRef),
    dueDate,
    isOverdue: isTaskOverdue({ status: task.status, dueDate }, today),
    submittedAt: task.submittedAt?.toISOString() ?? null,
    completedAt: task.completedAt?.toISOString() ?? null,
    createdAt: task.createdAt.toISOString(),
  };
}

const zeroes = <K extends string>(keys: K[]): Record<K, number> =>
  Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>;

/**
 * Reports and dashboard statistics, all counted from the database.
 * A task is counted once however many people share it; per-person rows
 * (workload) count it for each assignee and say so. Raw counts are shown
 * as they are and never turned into a performance score.
 */
@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orgClock: OrgClockService,
  ) {}

  async clock(): Promise<Clock> {
    const timezone = await this.orgClock.timezone();
    return { timezone, today: dayInTimezone(new Date(), timezone) };
  }

  /** A from/to period in the organisation's days; 30 days by default. */
  period(query: PeriodQuery, today: string): Period {
    const to = query.to ?? today;
    const from = query.from ?? addDays(to, -29);
    const days =
      (toDbDate(to).getTime() - toDbDate(from).getTime()) / 86_400_000;
    if (days < 0) {
      throw new BadRequestException('"From" must be on or before "to".');
    }
    if (days >= MAX_REPORT_DAYS) {
      throw new BadRequestException(
        `Choose a period of up to ${MAX_REPORT_DAYS} days.`,
      );
    }
    return { from, to };
  }

  /** Timestamps inside a period of organisation days. */
  private between(period: Period, timezone: string) {
    return {
      gte: startOfDay(period.from, timezone),
      lt: startOfDay(addDays(period.to, 1), timezone),
    };
  }

  // ---------------------------------------------------------------- overview

  async overview(): Promise<ReportsOverview> {
    const clock = await this.clock();
    const { today } = clock;
    const live: Prisma.TaskWhereInput = { project: { archivedAt: null } };
    const open: Prisma.TaskWhereInput = {
      ...live,
      status: { not: 'COMPLETED' },
    };

    const [
      projectGroups,
      statusGroups,
      priorityGroups,
      overdue,
      upcoming,
      awaitingReview,
      workload,
      trend,
      projectProgress,
      activity,
      announcements,
    ] = await Promise.all([
      this.prisma.project.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.task.groupBy({
        by: ['status'],
        where: live,
        _count: { _all: true },
      }),
      this.prisma.task.groupBy({
        by: ['priority'],
        where: open,
        _count: { _all: true },
      }),
      this.prisma.task.count({
        where: { ...open, dueDate: { lt: toDbDate(today) } },
      }),
      this.prisma.task.findMany({
        where: {
          ...open,
          dueDate: {
            gte: toDbDate(today),
            lte: toDbDate(addDays(today, 7)),
          },
        },
        include: reportTaskInclude,
        orderBy: [{ dueDate: 'asc' }, { priority: 'desc' }],
        take: 10,
      }),
      this.prisma.task.findMany({
        where: { ...live, status: 'IN_REVIEW' },
        include: reportTaskInclude,
        orderBy: { submittedAt: 'asc' },
        take: 10,
      }),
      this.workload(this.period({}, today), clock),
      this.trend(12, clock),
      this.projectProgress(false, clock),
      this.prisma.activityLog.findMany({
        where: { projectId: { not: null } },
        include: {
          actor: userRefSelect,
          project: { select: { id: true, name: true } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 15,
      }),
      this.prisma.announcement.findMany({
        where: { status: 'PUBLISHED' },
        select: { id: true, title: true, publishedAt: true },
        orderBy: { publishedAt: 'desc' },
        take: 5,
      }),
    ]);

    const projects = zeroes(PROJECT_STATUSES);
    for (const g of projectGroups) projects[g.status] = g._count._all;
    const byStatus = zeroes(TASK_STATUSES);
    for (const g of statusGroups) byStatus[g.status] = g._count._all;
    const byPriority = zeroes(PRIORITIES);
    for (const g of priorityGroups) byPriority[g.priority] = g._count._all;

    return {
      today,
      projects,
      tasks: {
        total: Object.values(byStatus).reduce((a, b) => a + b, 0),
        byStatus,
        byPriority,
        overdue,
      },
      upcoming: upcoming.map((t) => toReportRow(t, today)),
      awaitingReview: awaitingReview.map((t) => toReportRow(t, today)),
      workload,
      trend,
      projectProgress,
      recentActivity: activity.map((row) => ({
        id: row.id,
        action: row.action,
        entityType: row.entityType,
        entityId: row.entityId,
        actor: (row.actor as UserRef | null) ?? null,
        summary: describe(row),
        createdAt: row.createdAt.toISOString(),
        project: row.project,
      })),
      recentAnnouncements: announcements.map((a) => ({
        id: a.id,
        title: a.title,
        publishedAt: (a.publishedAt ?? new Date()).toISOString(),
      })),
    };
  }

  // -------------------------------------------------------- project progress

  async projectProgress(
    includeArchived: boolean,
    clock: Clock,
  ): Promise<ProjectProgressRow[]> {
    const projectWhere: Prisma.ProjectWhereInput = includeArchived
      ? {}
      : { archivedAt: null };
    const [projects, taskGroups, overdueGroups, milestoneGroups] =
      await Promise.all([
        this.prisma.project.findMany({
          where: projectWhere,
          include: {
            owner: userRefSelect,
            _count: { select: { members: { where: { removedAt: null } } } },
          },
          orderBy: { name: 'asc' },
        }),
        this.prisma.task.groupBy({
          by: ['projectId', 'status'],
          where: { project: projectWhere },
          _count: { _all: true },
        }),
        this.prisma.task.groupBy({
          by: ['projectId'],
          where: {
            project: projectWhere,
            status: { not: 'COMPLETED' },
            dueDate: { lt: toDbDate(clock.today) },
          },
          _count: { _all: true },
        }),
        this.prisma.milestone.groupBy({
          by: ['projectId', 'status'],
          where: { project: projectWhere },
          _count: { _all: true },
        }),
      ]);

    return projects.map((p) => {
      const tasks = {
        total: 0,
        completed: 0,
        inReview: 0,
        open: 0,
        overdue: 0,
      };
      for (const g of taskGroups) {
        if (g.projectId !== p.id) continue;
        tasks.total += g._count._all;
        if (g.status === 'COMPLETED') tasks.completed += g._count._all;
        else tasks.open += g._count._all;
        if (g.status === 'IN_REVIEW') tasks.inReview += g._count._all;
      }
      tasks.overdue =
        overdueGroups.find((g) => g.projectId === p.id)?._count._all ?? 0;
      const milestones = { total: 0, completed: 0 };
      for (const g of milestoneGroups) {
        if (g.projectId !== p.id) continue;
        milestones.total += g._count._all;
        if (g.status === 'COMPLETED') milestones.completed += g._count._all;
      }
      return {
        project: {
          id: p.id,
          key: p.key,
          name: p.name,
          status: p.status,
          priority: p.priority,
          targetDate: fromDbDate(p.targetDate),
        },
        owner: p.owner as UserRef,
        memberCount: p._count.members,
        tasks,
        completionPct:
          tasks.total === 0
            ? null
            : Math.round((tasks.completed / tasks.total) * 100),
        milestones,
      };
    });
  }

  // ------------------------------------------------------------- task lists

  private taskWhere(
    query: TaskReportQuery,
    clock: Clock,
  ): {
    where: Prisma.TaskWhereInput;
    orderBy: Prisma.TaskOrderByWithRelationInput[];
  } {
    const view = query.view ?? 'all';
    const and: Prisma.TaskWhereInput[] = [];
    // Archived projects only appear when that project is asked for.
    if (query.projectId) and.push({ projectId: query.projectId });
    else and.push({ project: { archivedAt: null } });
    if (query.status) and.push({ status: query.status });
    if (query.priority) and.push({ priority: query.priority });
    if (query.assigneeId) {
      and.push({ assignees: { some: { userId: query.assigneeId } } });
    }
    if (query.dueFrom || query.dueTo) {
      and.push({
        dueDate: {
          ...(query.dueFrom ? { gte: toDbDate(query.dueFrom) } : {}),
          ...(query.dueTo ? { lte: toDbDate(query.dueTo) } : {}),
        },
      });
    }
    if (query.completedFrom || query.completedTo) {
      and.push({
        completedAt: {
          ...(query.completedFrom
            ? { gte: startOfDay(query.completedFrom, clock.timezone) }
            : {}),
          ...(query.completedTo
            ? { lt: startOfDay(addDays(query.completedTo, 1), clock.timezone) }
            : {}),
        },
      });
    }
    let orderBy: Prisma.TaskOrderByWithRelationInput[] = [
      { createdAt: 'desc' },
    ];
    if (view === 'overdue') {
      and.push({
        status: { not: 'COMPLETED' },
        dueDate: { lt: toDbDate(clock.today) },
      });
      orderBy = [{ dueDate: 'asc' }, { priority: 'desc' }];
    } else if (view === 'pending-review') {
      and.push({ status: 'IN_REVIEW' });
      orderBy = [{ submittedAt: 'asc' }];
    } else if (view === 'completed') {
      and.push({ status: 'COMPLETED' });
      orderBy = [{ completedAt: 'desc' }];
    }
    orderBy.push({ id: 'asc' });
    return { where: { AND: and }, orderBy };
  }

  async tasks(
    query: TaskReportQuery,
    clock: Clock,
  ): Promise<{ rows: ReportTaskRow[]; total: number }> {
    const { where, orderBy } = this.taskWhere(query, clock);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 50;
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.task.findMany({
        where,
        include: reportTaskInclude,
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.task.count({ where }),
    ]);
    return { rows: rows.map((t) => toReportRow(t, clock.today)), total };
  }

  async allTasks(
    query: TaskReportQuery,
    clock: Clock,
  ): Promise<ReportTaskRow[]> {
    const { where, orderBy } = this.taskWhere(query, clock);
    const rows = await this.prisma.task.findMany({
      where,
      include: reportTaskInclude,
      orderBy,
      take: CSV_ROW_LIMIT,
    });
    return rows.map((t) => toReportRow(t, clock.today));
  }

  // ---------------------------------------------------------------- workload

  /**
   * Open work for every active Team Member, plus what they completed and
   * logged in the period. A shared task is listed for each person on it.
   */
  async workload(period: Period, clock: Clock): Promise<WorkloadRow[]> {
    const dueSoonEnd = addDays(clock.today, 7);
    const [members, openAssignments, completedAssignments, logged] =
      await Promise.all([
        this.prisma.user.findMany({
          where: { isActive: true, role: 'MEMBER' },
          select: { id: true, name: true, role: true },
          orderBy: { name: 'asc' },
        }),
        this.prisma.taskAssignee.findMany({
          where: {
            user: { isActive: true, role: 'MEMBER' },
            task: {
              project: { archivedAt: null },
              status: { not: 'COMPLETED' },
            },
          },
          select: {
            userId: true,
            task: { select: { status: true, dueDate: true } },
          },
        }),
        this.prisma.taskAssignee.groupBy({
          by: ['userId'],
          where: {
            task: {
              status: 'COMPLETED',
              completedAt: this.between(period, clock.timezone),
            },
          },
          _count: { _all: true },
        }),
        this.prisma.workLog.groupBy({
          by: ['userId'],
          where: {
            workDate: {
              gte: toDbDate(period.from),
              lte: toDbDate(period.to),
            },
          },
          _sum: { minutesSpent: true },
        }),
      ]);

    const rows = new Map<string, WorkloadRow>(
      members.map((m) => [
        m.id,
        {
          user: m,
          open: 0,
          todo: 0,
          inProgress: 0,
          inReview: 0,
          revisionRequired: 0,
          onHold: 0,
          overdue: 0,
          dueSoon: 0,
          completed: 0,
          minutesLogged: 0,
        },
      ]),
    );
    const statusKey: Record<
      Exclude<TaskStatus, 'COMPLETED'>,
      keyof WorkloadRow
    > = {
      TODO: 'todo',
      IN_PROGRESS: 'inProgress',
      IN_REVIEW: 'inReview',
      REVISION_REQUIRED: 'revisionRequired',
      ON_HOLD: 'onHold',
    };
    for (const a of openAssignments) {
      const row = rows.get(a.userId);
      if (!row || a.task.status === 'COMPLETED') continue;
      row.open += 1;
      (row[statusKey[a.task.status]] as number) += 1;
      const due = fromDbDate(a.task.dueDate);
      if (due && due < clock.today) row.overdue += 1;
      else if (due && due <= dueSoonEnd) row.dueSoon += 1;
    }
    for (const g of completedAssignments) {
      const row = rows.get(g.userId);
      if (row) row.completed = g._count._all;
    }
    for (const g of logged) {
      const row = rows.get(g.userId);
      if (row) row.minutesLogged = g._sum.minutesSpent ?? 0;
    }
    return [...rows.values()];
  }

  // ------------------------------------------------------------------- trend

  /** Tasks created and completed per week (Monday start), oldest first. */
  async trend(weeks: number, clock: Clock): Promise<TrendPoint[]> {
    const firstWeek = addDays(mondayOf(clock.today), -7 * (weeks - 1));
    const since = startOfDay(firstWeek, clock.timezone);
    const [created, completed] = await Promise.all([
      this.prisma.task.findMany({
        where: { createdAt: { gte: since } },
        select: { createdAt: true },
      }),
      this.prisma.task.findMany({
        where: { status: 'COMPLETED', completedAt: { gte: since } },
        select: { completedAt: true },
      }),
    ]);
    const points = new Map<string, TrendPoint>();
    for (let i = 0; i < weeks; i++) {
      const weekStart = addDays(firstWeek, 7 * i);
      points.set(weekStart, { weekStart, created: 0, completed: 0 });
    }
    const weekOf = (instant: Date) =>
      points.get(mondayOf(dayInTimezone(instant, clock.timezone)));
    for (const t of created) {
      const point = weekOf(t.createdAt);
      if (point) point.created += 1;
    }
    for (const t of completed) {
      const point = t.completedAt ? weekOf(t.completedAt) : undefined;
      if (point) point.completed += 1;
    }
    return [...points.values()];
  }

  // --------------------------------------------------------------- work logs

  private workLogWhere(
    actor: AuthUser,
    query: WorkLogReportQuery,
    period: Period,
  ): Prisma.WorkLogWhereInput {
    return {
      // A Team Member only ever sees their own time.
      userId: actor.role === 'ADMIN' ? query.userId : actor.id,
      projectId: query.projectId,
      workDate: { gte: toDbDate(period.from), lte: toDbDate(period.to) },
    };
  }

  async workLogs(
    actor: AuthUser,
    query: WorkLogReportQuery,
    period: Period,
  ): Promise<WorkLogReport> {
    const rows = await this.prisma.workLog.findMany({
      where: this.workLogWhere(actor, query, period),
      select: {
        userId: true,
        workDate: true,
        minutesSpent: true,
        blockers: true,
        user: userRefSelect,
        project: { select: { id: true, key: true, name: true } },
      },
    });
    const people = new Map<
      string,
      WorkLogReport['byPerson'][number] & { dates: Set<string> }
    >();
    const projects = new Map<string, WorkLogReport['byProject'][number]>();
    const days = new Map<string, number>();
    let totalMinutes = 0;
    for (const r of rows) {
      const date = fromDbDate(r.workDate)!;
      totalMinutes += r.minutesSpent;
      let person = people.get(r.userId);
      if (!person) {
        person = {
          user: r.user as UserRef,
          minutes: 0,
          entries: 0,
          days: 0,
          blockers: 0,
          dates: new Set(),
        };
        people.set(r.userId, person);
      }
      person.minutes += r.minutesSpent;
      person.entries += 1;
      person.dates.add(date);
      if (r.blockers) person.blockers += 1;
      const project = projects.get(r.project.id) ?? {
        project: r.project,
        minutes: 0,
      };
      project.minutes += r.minutesSpent;
      projects.set(r.project.id, project);
      days.set(date, (days.get(date) ?? 0) + r.minutesSpent);
    }
    return {
      ...period,
      totalMinutes,
      entries: rows.length,
      byPerson: [...people.values()]
        .map(({ dates, ...p }) => ({ ...p, days: dates.size }))
        .sort(
          (a, b) =>
            b.minutes - a.minutes || a.user.name.localeCompare(b.user.name),
        ),
      byProject: [...projects.values()].sort((a, b) => b.minutes - a.minutes),
      byDay: [...days.entries()]
        .map(([date, minutes]) => ({ date, minutes }))
        .sort((a, b) => a.date.localeCompare(b.date)),
    };
  }

  /** Every entry in the period, for the CSV export. */
  workLogEntries(actor: AuthUser, query: WorkLogReportQuery, period: Period) {
    return this.prisma.workLog.findMany({
      where: this.workLogWhere(actor, query, period),
      include: {
        user: userRefSelect,
        project: { select: { key: true, name: true } },
        task: {
          select: {
            number: true,
            title: true,
            project: { select: { key: true } },
          },
        },
      },
      orderBy: [{ workDate: 'asc' }, { createdAt: 'asc' }],
      take: CSV_ROW_LIMIT,
    });
  }

  // ----------------------------------------------------- a person's activity

  /** Whose history to show: your own, or anyone's for the Admin. */
  async subject(actor: AuthUser, userId: string | undefined): Promise<UserRef> {
    const id = actor.role === 'ADMIN' && userId ? userId : actor.id;
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, name: true, role: true },
    });
    if (!user) throw new NotFoundException('User not found.');
    return user;
  }

  async activity(
    subject: UserRef,
    query: MyActivityQuery,
    clock: Clock,
  ): Promise<MyActivityItem[]> {
    const period = this.period(query, clock.today);
    const at = this.between(period, clock.timezone);
    const userId = subject.id;
    const taskSelect = {
      select: {
        id: true,
        number: true,
        title: true,
        project: { select: { id: true, key: true, name: true } },
      },
    } as const;
    const take = ACTIVITY_LIMIT;

    const [assignments, updates, reviews, comments, logs] = await Promise.all([
      this.prisma.taskAssignmentHistory.findMany({
        where: { userId, createdAt: at },
        include: { task: taskSelect, actor: userRefSelect },
        orderBy: { createdAt: 'desc' },
        take,
      }),
      this.prisma.taskUpdate.findMany({
        where: { userId, createdAt: at },
        include: { task: taskSelect },
        orderBy: { createdAt: 'desc' },
        take,
      }),
      this.prisma.taskReview.findMany({
        where: {
          createdAt: at,
          OR: [
            // Their own submissions…
            { type: 'SUBMISSION', actorId: userId },
            // …and the reviews of tasks they have been assigned to.
            {
              type: { in: ['APPROVE', 'REQUEST_CHANGES', 'REOPEN'] },
              task: { assignmentHistory: { some: { userId } } },
            },
          ],
        },
        include: { task: taskSelect, actor: userRefSelect },
        orderBy: { createdAt: 'desc' },
        take,
      }),
      this.prisma.taskComment.findMany({
        where: { authorId: userId, deletedAt: null, createdAt: at },
        include: { task: taskSelect },
        orderBy: { createdAt: 'desc' },
        take,
      }),
      this.prisma.workLog.findMany({
        where: {
          userId,
          workDate: { gte: toDbDate(period.from), lte: toDbDate(period.to) },
        },
        include: {
          task: taskSelect,
          project: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: 'desc' },
        take,
      }),
    ]);

    type TaskBits = {
      id: string;
      number: number;
      title: string;
      project: { id: string; key: string; name: string };
    };
    const item = (
      id: string,
      kind: MyActivityKind,
      when: Date,
      task: TaskBits | null,
      text: string | null,
      actor: UserRef | null = null,
      project: { id: string; name: string } | null = null,
    ): MyActivityItem => ({
      id,
      kind,
      at: when.toISOString(),
      task: task
        ? { id: task.id, ref: taskRef(task), title: task.title }
        : null,
      project:
        project ??
        (task ? { id: task.project.id, name: task.project.name } : null),
      actor: actor && actor.id !== userId ? actor : null,
      text,
    });
    const reviewKind: Record<string, MyActivityKind> = {
      SUBMISSION: 'SUBMITTED',
      APPROVE: 'APPROVED',
      REQUEST_CHANGES: 'CHANGES_REQUESTED',
      REOPEN: 'REOPENED',
    };

    const items: MyActivityItem[] = [
      ...assignments.map((a) =>
        item(
          a.id,
          a.action === 'ADDED' ? 'ASSIGNED' : 'UNASSIGNED',
          a.createdAt,
          a.task,
          null,
          a.actor as UserRef,
        ),
      ),
      ...updates.map((u) =>
        item(
          u.id,
          'UPDATE',
          u.createdAt,
          u.task,
          `${u.progressPct}% · ${u.summary}`,
        ),
      ),
      ...reviews.map((r) =>
        item(
          r.id,
          reviewKind[r.type],
          r.createdAt,
          r.task,
          r.note,
          r.actor as UserRef,
        ),
      ),
      ...comments.map((c) =>
        item(c.id, 'COMMENT', c.createdAt, c.task, shorten(c.body)),
      ),
      ...logs.map((l) =>
        item(
          l.id,
          'WORK_LOG',
          l.createdAt,
          l.task,
          `${fromDbDate(l.workDate)} · ${l.minutesSpent} min · ${shorten(l.summary)}`,
          null,
          l.project,
        ),
      ),
    ];
    return items
      .sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id))
      .slice(0, ACTIVITY_LIMIT);
  }

  /** A person's own tasks: still to finish, or completed. */
  async personTasks(
    subject: UserRef,
    query: MyTasksQuery,
    clock: Clock,
  ): Promise<ReportTaskRow[]> {
    const completed = query.view === 'completed';
    const rows = await this.prisma.task.findMany({
      where: {
        assignees: { some: { userId: subject.id } },
        status: completed ? 'COMPLETED' : { not: 'COMPLETED' },
        ...(completed ? {} : { project: { archivedAt: null } }),
      },
      include: reportTaskInclude,
      orderBy: completed
        ? [{ completedAt: 'desc' }, { id: 'asc' }]
        : [{ dueDate: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }],
      take: CSV_ROW_LIMIT,
    });
    return rows.map((t) => toReportRow(t, clock.today));
  }
}

function shorten(text: string, max = 200): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}
