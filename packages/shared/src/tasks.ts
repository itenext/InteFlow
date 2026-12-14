import { TaskStatus } from './enums.js';

/**
 * A task is overdue when it has a due date in the past and is not Completed.
 * This is a calculated indicator, never a stored workflow status.
 */
export function isTaskOverdue(
  task: { status: TaskStatus; dueDate: Date | string | null },
  now: Date = new Date(),
): boolean {
  if (!task.dueDate || task.status === TaskStatus.COMPLETED) {
    return false;
  }
  return new Date(task.dueDate).getTime() < now.getTime();
}
