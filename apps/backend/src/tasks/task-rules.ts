import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';

/** The due date cannot be before the start date. */
export function assertTaskDates(
  startDate: string | null | undefined,
  dueDate: string | null | undefined,
): void {
  if (startDate && dueDate && dueDate < startDate) {
    throw new BadRequestException(
      'The due date cannot be before the start date.',
    );
  }
}

/**
 * Assignees must be active Team Members who currently belong to the
 * project. Returns their names by id.
 */
export async function requireAssignableUsers(
  tx: Prisma.TransactionClient,
  projectId: string,
  userIds: string[],
): Promise<Map<string, string>> {
  const unique = [...new Set(userIds)];
  if (unique.length === 0) return new Map();
  const members = await tx.projectMember.findMany({
    where: {
      projectId,
      userId: { in: unique },
      removedAt: null,
      user: { isActive: true, role: 'MEMBER' },
    },
    select: { user: { select: { id: true, name: true } } },
  });
  if (members.length !== unique.length) {
    throw new BadRequestException(
      'Tasks can only be assigned to active Team Members of this project.',
    );
  }
  return new Map(members.map((m) => [m.user.id, m.user.name]));
}

/** The milestone must belong to the same project. */
export async function requireMilestoneInProject(
  tx: Prisma.TransactionClient,
  projectId: string,
  milestoneId: string | null | undefined,
): Promise<void> {
  if (!milestoneId) return;
  const found = await tx.milestone.findFirst({
    where: { id: milestoneId, projectId },
    select: { id: true },
  });
  if (!found) {
    throw new BadRequestException('Choose a milestone from the same project.');
  }
}

/**
 * Task progress: the average of each current assignee's latest update
 * (0 for someone who has not reported yet). Returns per-person values too.
 */
export async function computeProgress(
  db: Prisma.TransactionClient,
  taskId: string,
): Promise<{ overall: number | null; byUser: Map<string, number> }> {
  const assignees = await db.taskAssignee.findMany({
    where: { taskId },
    select: { userId: true },
  });
  const latest = await db.taskUpdate.findMany({
    where: { taskId },
    orderBy: { createdAt: 'desc' },
    distinct: ['userId'],
    select: { userId: true, progressPct: true },
  });
  const byUser = new Map(latest.map((u) => [u.userId, u.progressPct]));
  if (assignees.length === 0) return { overall: null, byUser };
  const sum = assignees.reduce((s, a) => s + (byUser.get(a.userId) ?? 0), 0);
  return { overall: Math.round(sum / assignees.length), byUser };
}
