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
 * Each assignee's own latest reported progress, per task. A shared task has
 * no single overall percentage, so nothing here is averaged.
 */
export async function loadAssigneeProgress(
  db: Prisma.TransactionClient,
  taskIds: string[],
): Promise<Map<string, Map<string, number>>> {
  const result = new Map<string, Map<string, number>>();
  if (taskIds.length === 0) return result;
  const latest = await db.taskUpdate.findMany({
    where: { taskId: { in: taskIds } },
    orderBy: { createdAt: 'desc' },
    distinct: ['taskId', 'userId'],
    select: { taskId: true, userId: true, progressPct: true },
  });
  for (const u of latest) {
    let byUser = result.get(u.taskId);
    if (!byUser) result.set(u.taskId, (byUser = new Map()));
    byUser.set(u.userId, u.progressPct);
  }
  return result;
}
