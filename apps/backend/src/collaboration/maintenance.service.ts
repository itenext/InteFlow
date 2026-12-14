import {
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.validation.js';
import { PrismaService } from '../database/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { StorageService } from '../storage/storage.service.js';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/**
 * Retention clean-up, every 6 hours (not in tests):
 * - notifications older than 180 days are deleted;
 * - deleted files are removed from storage 30 days after deletion;
 * - uploads never confirmed or never attached are removed after a day.
 */
@Injectable()
export class MaintenanceService
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(MaintenanceService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly notifications: NotificationsService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  onApplicationBootstrap(): void {
    if (this.config.get('NODE_ENV', { infer: true }) === 'test') return;
    this.timer = setInterval(() => void this.run(), 6 * HOUR_MS);
    this.timer.unref();
    setTimeout(() => void this.run(), 60_000).unref();
  }

  onApplicationShutdown(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async run(now = new Date()): Promise<void> {
    try {
      const notifications = await this.notifications.purgeOld(now);
      const files = await this.purgeFiles(now);
      if (notifications || files) {
        this.logger.log(
          `Clean-up: ${notifications} old notifications, ${files} files removed from storage`,
        );
      }
    } catch (error) {
      this.logger.error(`Clean-up failed: ${String(error)}`);
    }
  }

  /** @returns how many stored files were removed. */
  async purgeFiles(now = new Date()): Promise<number> {
    let removed = 0;

    // Deleted 30+ days ago: remove the object, keep the record.
    const deleted = await this.prisma.attachment.findMany({
      where: {
        deletedAt: { lt: new Date(now.getTime() - 30 * DAY_MS) },
        purgedAt: null,
      },
      select: { id: true, storageKey: true },
      take: 500,
    });
    for (const file of deleted) {
      await this.storage.driver.remove(file.storageKey);
      await this.prisma.attachment.update({
        where: { id: file.id },
        data: { purgedAt: now },
      });
      removed += 1;
    }

    // Abandoned uploads (never confirmed, or never attached): no history to keep.
    const abandoned = await this.prisma.attachment.findMany({
      where: {
        createdAt: { lt: new Date(now.getTime() - DAY_MS) },
        deletedAt: null,
        OR: [
          { uploadedAt: null },
          {
            taskId: null,
            projectId: null,
            messageId: null,
            announcementId: null,
            taskUpdateId: null,
          },
        ],
      },
      select: { id: true, storageKey: true },
      take: 500,
    });
    for (const file of abandoned) {
      await this.storage.driver.remove(file.storageKey);
      await this.prisma.attachment.delete({ where: { id: file.id } });
      removed += 1;
    }
    return removed;
  }
}
