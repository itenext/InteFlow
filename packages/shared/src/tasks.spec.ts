import { describe, expect, it } from 'vitest';
import { TaskStatus } from './enums.js';
import { isTaskOverdue, nextOccurrenceDate, todayInTimezone } from './tasks.js';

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

describe('nextOccurrenceDate', () => {
  it('moves by a day and a week, across months and years', () => {
    expect(nextOccurrenceDate('2026-12-31', 'DAILY')).toBe('2027-01-01');
    expect(nextOccurrenceDate('2026-12-28', 'WEEKLY')).toBe('2027-01-04');
  });

  it('keeps the day of the month, or the last day of a shorter month', () => {
    expect(nextOccurrenceDate('2026-12-15', 'MONTHLY')).toBe('2027-01-15');
    expect(nextOccurrenceDate('2027-01-31', 'MONTHLY')).toBe('2027-02-28');
    expect(nextOccurrenceDate('2028-01-31', 'MONTHLY')).toBe('2028-02-29');
  });
});
