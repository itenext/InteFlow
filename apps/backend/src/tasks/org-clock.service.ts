import { Injectable } from '@nestjs/common';
import { todayInTimezone } from '@inteflow/shared';
import { PrismaService } from '../database/prisma.service.js';

/** "Today" for overdue checks, in the organisation's timezone. */
@Injectable()
export class OrgClockService {
  constructor(private readonly prisma: PrismaService) {}

  async timezone(): Promise<string> {
    const settings = await this.prisma.organizationSettings.findUnique({
      where: { id: 1 },
      select: { defaultTimezone: true },
    });
    return settings?.defaultTimezone ?? 'Asia/Kolkata';
  }

  async today(): Promise<string> {
    return todayInTimezone(await this.timezone());
  }
}

/** The calendar day ("YYYY-MM-DD") of an instant in a timezone. */
export function dayInTimezone(instant: Date, timezone: string): string {
  return todayInTimezone(timezone, instant);
}

/**
 * The instant a calendar day starts in a timezone, e.g. 2026-12-15 in
 * Asia/Kolkata is 2026-12-14T18:30Z. Used to filter timestamps by the
 * organisation's days.
 */
export function startOfDay(date: string, timezone: string): Date {
  const utcMidnight = Date.parse(`${date}T00:00:00Z`);
  let guess = utcMidnight;
  // Two passes settle the offset, including across a DST change.
  for (let i = 0; i < 2; i++) {
    guess = utcMidnight - offsetMs(new Date(guess), timezone);
  }
  return new Date(guess);
}

/** The timezone's offset from UTC at an instant, in milliseconds. */
function offsetMs(instant: Date, timezone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(instant);
  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/** Adds days to a "YYYY-MM-DD" date. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
