import { describe, expect, it } from 'vitest';
import { TaskStatus } from './enums.js';
import { isTaskOverdue } from './tasks.js';

describe('isTaskOverdue', () => {
  const now = new Date('2026-12-14T12:00:00Z');

  it('is overdue when the due date has passed and the task is open', () => {
    expect(
      isTaskOverdue(
        { status: TaskStatus.IN_PROGRESS, dueDate: '2026-12-13T12:00:00Z' },
        now,
      ),
    ).toBe(true);
  });

  it('is never overdue once Completed', () => {
    expect(
      isTaskOverdue(
        { status: TaskStatus.COMPLETED, dueDate: '2026-12-01T00:00:00Z' },
        now,
      ),
    ).toBe(false);
  });

  it('is not overdue without a due date or before the due date', () => {
    expect(isTaskOverdue({ status: TaskStatus.TODO, dueDate: null }, now)).toBe(
      false,
    );
    expect(
      isTaskOverdue(
        { status: TaskStatus.TODO, dueDate: '2026-12-15T00:00:00Z' },
        now,
      ),
    ).toBe(false);
  });
});
