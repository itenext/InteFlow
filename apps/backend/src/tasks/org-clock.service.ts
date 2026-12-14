import { Injectable } from '@nestjs/common';
import { todayInTimezone } from '@inteflow/shared';
import { PrismaService } from '../database/prisma.service.js';

/** "Today" for overdue checks, in the organisation's timezone. */
@Injectable()
export class OrgClockService {
  constructor(private readonly prisma: PrismaService) {}

  async today(): Promise<string> {
    const settings = await this.prisma.organizationSettings.findUnique({
      where: { id: 1 },
      select: { defaultTimezone: true },
    });
    return todayInTimezone(settings?.defaultTimezone ?? 'Asia/Kolkata');
  }
}

/** Adds days to a "YYYY-MM-DD" date. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
