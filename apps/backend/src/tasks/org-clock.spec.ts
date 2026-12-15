import { describe, expect, it } from 'vitest';
import { addDays, dayInTimezone, startOfDay } from './org-clock.service.js';

describe('org clock helpers', () => {
  it('finds when a day starts in a timezone', () => {
    expect(startOfDay('2026-12-15', 'Asia/Kolkata').toISOString()).toBe(
      '2026-12-14T18:30:00.000Z',
    );
    expect(startOfDay('2026-12-15', 'UTC').toISOString()).toBe(
      '2026-12-15T00:00:00.000Z',
    );
    // New York in winter is UTC-5, in summer UTC-4.
    expect(startOfDay('2026-01-10', 'America/New_York').toISOString()).toBe(
      '2026-01-10T05:00:00.000Z',
    );
    expect(startOfDay('2026-07-10', 'America/New_York').toISOString()).toBe(
      '2026-07-10T04:00:00.000Z',
    );
  });

  it('reads the local day of an instant', () => {
    const instant = new Date('2026-12-14T20:00:00Z');
    expect(dayInTimezone(instant, 'Asia/Kolkata')).toBe('2026-12-15');
    expect(dayInTimezone(instant, 'UTC')).toBe('2026-12-14');
  });

  it('adds days across months', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
  });
});
