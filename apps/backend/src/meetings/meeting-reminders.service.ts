import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MEETING_REMINDER_MINUTES } from '@inteflow/shared';
import type { Env } from '../config/env.validation.js';
import { PrismaService } from '../database/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { OrgClockService } from '../tasks/org-clock.service.js';
import { formatWhen } from './meetings.service.js';

const MINUTE_MS = 60 * 1000;

/**
 * "Starts soon" reminders, checked every minute (not in tests): once per
 * meeting, to the organizer and everyone invited who has not declined.
 * Moving a meeting clears the mark, so the reminder follows the new time.
 */
@Injectable()
export class MeetingRemindersService
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(MeetingRemindersService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly clock: OrgClockService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  onApplicationBootstrap(): void {
    if (this.config.get('NODE_ENV', { infer: true }) === 'test') return;
    this.timer = setInterval(() => void this.safeRun(), MINUTE_MS);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async safeRun(): Promise<void> {
    try {
      await this.run();
    } catch (error) {
      this.logger.error(`Meeting reminders failed: ${String(error)}`);
    }
  }

  /** @returns how many meetings a reminder went out for. */
  async run(now = new Date()): Promise<number> {
    const soon = new Date(now.getTime() + MEETING_REMINDER_MINUTES * MINUTE_MS);
    const due = await this.prisma.meeting.findMany({
      where: {
        cancelledAt: null,
        reminderSentAt: null,
        startsAt: { gt: now, lte: soon },
      },
      include: { attendees: { select: { userId: true, response: true } } },
    });
    if (due.length === 0) return 0;
    const timezone = await this.clock.timezone();
    let sent = 0;
    for (const meeting of due) {
      // Claim it first, so two runs never send the same reminder.
      const claimed = await this.prisma.meeting.updateMany({
        where: { id: meeting.id, reminderSentAt: null },
        data: { reminderSentAt: now },
      });
      if (claimed.count === 0) continue;
      await this.notifications.notify({
        userIds: [
          meeting.organizerId,
          ...meeting.attendees
            .filter((a) => a.response !== 'DECLINED')
            .map((a) => a.userId),
        ],
        type: 'MEETING_REMINDER',
        entityType: 'MEETING',
        entityId: meeting.id,
        title: `"${meeting.title}" starts at ${formatWhen(meeting.startsAt, timezone)}`,
      });
      sent += 1;
    }
    return sent;
  }
}
