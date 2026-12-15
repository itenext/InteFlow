import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NotificationType } from '@inteflow/shared';
import type { Env } from '../config/env.validation.js';
import { PrismaService } from '../database/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { fromDbDate, toDbDate } from '../projects/project.mapper.js';
import {
  addDays,
  dayInTimezone,
  OrgClockService,
  startOfDay,
} from './org-clock.service.js';
import { taskRef } from './task.mapper.js';

const HOUR_MS = 60 * 60 * 1000;

/**
 * Deadline reminders, checked every hour (not in tests):
 * - "due tomorrow" and "due today" to each assignee, once per day;
 * - "overdue" to each assignee and the Admin, once after the due date.
 * Tasks in archived projects, completed tasks and tasks without a due date
 * are skipped. People who turned a type off in My Profile are skipped too.
 */
@Injectable()
export class TaskRemindersService
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(TaskRemindersService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly clock: OrgClockService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  onApplicationBootstrap(): void {
    if (this.config.get('NODE_ENV', { infer: true }) === 'test') return;
    this.timer = setInterval(() => void this.safeRun(), HOUR_MS);
    this.timer.unref();
    setTimeout(() => void this.safeRun(), 30_000).unref();
  }

  onApplicationShutdown(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async safeRun(): Promise<void> {
    try {
      const sent = await this.run();
      if (sent > 0) this.logger.log(`Sent ${sent} deadline reminders`);
    } catch (error) {
      this.logger.error(`Deadline reminders failed: ${String(error)}`);
    }
  }

  /** @returns how many tasks a reminder went out for. */
  async run(now = new Date()): Promise<number> {
    const timezone = await this.clock.timezone();
    const today = dayInTimezone(now, timezone);
    const tomorrow = addDays(today, 1);
    const sinceToday = startOfDay(today, timezone);

    const tasks = await this.prisma.task.findMany({
      where: {
        status: { not: 'COMPLETED' },
        project: { archivedAt: null },
        dueDate: { not: null, lte: toDbDate(tomorrow) },
        assignees: { some: {} },
      },
      select: {
        id: true,
        number: true,
        title: true,
        dueDate: true,
        project: { select: { key: true } },
        assignees: { select: { userId: true } },
      },
    });
    if (tasks.length === 0) return 0;
    const admins = await this.prisma.user.findMany({
      where: { role: 'ADMIN', isActive: true },
      select: { id: true },
    });

    let sent = 0;
    for (const task of tasks) {
      const due = fromDbDate(task.dueDate)!;
      const ref = `${taskRef(task)} "${task.title}"`;
      const assignees = task.assignees.map((a) => a.userId);
      if (due >= today) {
        // Due today or tomorrow: once per day.
        const fresh = await this.notYetSent(
          'TASK_DUE_SOON',
          task.id,
          assignees,
          sinceToday,
        );
        if (fresh.length === 0) continue;
        await this.notifications.notify({
          userIds: fresh,
          type: 'TASK_DUE_SOON',
          entityType: 'TASK',
          entityId: task.id,
          title: `${ref} is due ${due === today ? 'today' : 'tomorrow'}`,
        });
        sent += 1;
      } else {
        // Overdue: once, counted from the day after the due date.
        const fresh = await this.notYetSent(
          'TASK_OVERDUE',
          task.id,
          [...assignees, ...admins.map((a) => a.id)],
          startOfDay(addDays(due, 1), timezone),
        );
        if (fresh.length === 0) continue;
        await this.notifications.notify({
          userIds: fresh,
          type: 'TASK_OVERDUE',
          entityType: 'TASK',
          entityId: task.id,
          title: `${ref} is overdue (due ${due})`,
        });
        sent += 1;
      }
    }
    return sent;
  }

  /** The people who have not had this reminder for the task since `since`. */
  private async notYetSent(
    type: NotificationType,
    taskId: string,
    userIds: string[],
    since: Date,
  ): Promise<string[]> {
    const already = await this.prisma.notification.findMany({
      where: {
        type,
        entityId: taskId,
        userId: { in: userIds },
        createdAt: { gte: since },
      },
      select: { userId: true },
    });
    const done = new Set(already.map((n) => n.userId));
    return [...new Set(userIds)].filter((id) => !done.has(id));
  }
}
