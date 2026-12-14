import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';

/** The target date cannot be before the start date. */
export function assertDateOrder(
  startDate: string | null | undefined,
  targetDate: string | null | undefined,
): void {
  if (startDate && targetDate && targetDate < startDate) {
    throw new BadRequestException(
      'The target date cannot be before the start date.',
    );
  }
}

/**
 * Loads the given users and fails unless every one is an active account.
 * Returns them by id. Owners and members must be active.
 */
export async function requireActiveUsers(
  tx: Prisma.TransactionClient,
  ids: string[],
): Promise<Map<string, { id: string; name: string }>> {
  const unique = [...new Set(ids)];
  const users = await tx.user.findMany({
    where: { id: { in: unique }, isActive: true },
    select: { id: true, name: true },
  });
  if (users.length !== unique.length) {
    throw new BadRequestException(
      'Only active accounts can be added to a project.',
    );
  }
  return new Map(users.map((u) => [u.id, u]));
}
