import { ConflictException, Injectable } from '@nestjs/common';
import type { AccountUsage } from '@inteflow/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';

/**
 * Enforces the active-account limit (10 in Version 1, stored in
 * organization_settings so it can be raised later without code changes).
 */
@Injectable()
export class AccountLimitService {
  constructor(private readonly prisma: PrismaService) {}

  async usage(): Promise<AccountUsage> {
    const [settings, activeUsers] = await Promise.all([
      this.prisma.organizationSettings.findUniqueOrThrow({ where: { id: 1 } }),
      this.prisma.user.count({ where: { isActive: true } }),
    ]);
    return { activeUsers, maxActiveUsers: settings.maxActiveUsers };
  }

  /**
   * Call inside the transaction that adds an active account. Locks the
   * settings row so two simultaneous requests cannot both take the last place.
   */
  async assertCanAddActiveUser(tx: Prisma.TransactionClient): Promise<void> {
    const [settings] = await tx.$queryRaw<{ max_active_users: number }[]>`
      SELECT max_active_users FROM organization_settings WHERE id = 1 FOR UPDATE`;
    if (!settings) {
      throw new Error('organization_settings row is missing');
    }
    const active = await tx.user.count({ where: { isActive: true } });
    if (active >= settings.max_active_users) {
      throw new ConflictException(
        `The limit of ${settings.max_active_users} active accounts has been reached. Deactivate an account first.`,
      );
    }
  }
}
