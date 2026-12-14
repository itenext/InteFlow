import { describe, expect, it } from 'vitest';
import { TaskStatus } from './enums.js';
import { isTaskOverdue, todayInTimezone } from './tasks.js';

describe('isTaskOverdue', () => {
  const today = '2026-12-14';

  it('is overdue when the due day has passed and the task is open', () => {
    expect(
      isTaskOverdue(
        { status: TaskStatus.IN_PROGRESS, dueDate: '2026-12-13' },
        today,
      ),
    ).toBe(true);
  });

  it('is not overdue on the due day itself', () => {
    expect(
      isTaskOverdue({ status: TaskStatus.TODO, dueDate: '2026-12-14' }, today),
    ).toBe(false);
  });

  it('is never overdue once Completed', () => {
    expect(
      isTaskOverdue(
        { status: TaskStatus.COMPLETED, dueDate: '2026-12-01' },
        today,
      ),
    ).toBe(false);
  });

  it('is not overdue without a due date', () => {
    expect(
      isTaskOverdue({ status: TaskStatus.TODO, dueDate: null }, today),
    ).toBe(false);
  });
});

describe('todayInTimezone', () => {
  it('uses the given timezone', () => {
    const now = new Date('2026-12-14T20:00:00Z');
    expect(todayInTimezone('Asia/Kolkata', now)).toBe('2026-12-15');
    expect(todayInTimezone('UTC', now)).toBe('2026-12-14');
  });
});
