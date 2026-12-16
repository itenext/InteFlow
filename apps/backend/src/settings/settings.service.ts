import { Injectable } from '@nestjs/common';
import {
  AUDIT_CATEGORIES,
  type ApiSuccess,
  type AuditCategory,
  type AuditLogView,
  type OrganizationSettingsView,
  type UserRef,
} from '@inteflow/shared';
import type { ActivityLog, Prisma } from '../generated/prisma/client.js';
import type { AuthUser } from '../auth/auth-user.js';
import { AuditService } from '../common/audit/audit.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { describe } from '../projects/project-activity.service.js';
import { userRefSelect } from '../projects/project.mapper.js';
import {
  addDays,
  OrgClockService,
  startOfDay,
} from '../tasks/org-clock.service.js';
import type {
  ListAuditLogsQuery,
  UpdateSettingsDto,
} from './dto/settings.dto.js';

/** Most rows an audit CSV export holds. */
export const AUDIT_CSV_LIMIT = 10_000;

const include = {
  actor: userRefSelect,
  project: { select: { id: true, name: true } },
} as const;
type Row = Prisma.ActivityLogGetPayload<{ include: typeof include }>;

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly clock: OrgClockService,
  ) {}

  async get(): Promise<OrganizationSettingsView> {
    const [settings, activeUsers] = await Promise.all([
      this.prisma.organizationSettings.findUniqueOrThrow({ where: { id: 1 } }),
      this.prisma.user.count({ where: { isActive: true } }),
    ]);
    return {
      organizationName: settings.organizationName,
      defaultTimezone: settings.defaultTimezone,
      maxActiveUsers: settings.maxActiveUsers,
      activeUsers,
      updatedAt: settings.updatedAt.toISOString(),
    };
  }

  /** The account limit is fixed by the approved scope and not editable. */
  async update(
    actor: AuthUser,
    dto: UpdateSettingsDto,
  ): Promise<OrganizationSettingsView> {
    await this.prisma.$transaction(async (tx) => {
      const before = await tx.organizationSettings.findUniqueOrThrow({
        where: { id: 1 },
      });
      const data = {
        ...(dto.organizationName !== undefined
          ? { organizationName: dto.organizationName }
          : {}),
        ...(dto.defaultTimezone !== undefined
          ? { defaultTimezone: dto.defaultTimezone }
          : {}),
      };
      const fields = Object.keys(data).filter(
        (k) => data[k as keyof typeof data] !== before[k as keyof typeof data],
      );
      if (fields.length === 0) return;
      const after = await tx.organizationSettings.update({
        where: { id: 1 },
        data,
      });
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'settings.updated',
          entityType: 'settings',
          before: {
            organizationName: before.organizationName,
            defaultTimezone: before.defaultTimezone,
          },
          after: {
            organizationName: after.organizationName,
            defaultTimezone: after.defaultTimezone,
          },
          metadata: { fields },
        },
        tx,
      );
    });
    return this.get();
  }

  private async auditWhere(
    query: ListAuditLogsQuery,
  ): Promise<Prisma.ActivityLogWhereInput> {
    const timezone =
      query.from || query.to ? await this.clock.timezone() : 'UTC';
    return {
      ...(query.category
        ? { action: { startsWith: `${query.category}.` } }
        : {}),
      ...(query.actorId ? { actorId: query.actorId } : {}),
      ...(query.projectId ? { projectId: query.projectId } : {}),
      ...(query.from || query.to
        ? {
            createdAt: {
              ...(query.from ? { gte: startOfDay(query.from, timezone) } : {}),
              ...(query.to
                ? { lt: startOfDay(addDays(query.to, 1), timezone) }
                : {}),
            },
          }
        : {}),
    };
  }

  async auditLogs(
    query: ListAuditLogsQuery,
  ): Promise<ApiSuccess<AuditLogView[]>> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 50;
    const where = await this.auditWhere(query);
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.activityLog.findMany({
        where,
        include,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.activityLog.count({ where }),
    ]);
    const names = await this.userNames(rows);
    return {
      success: true,
      data: rows.map((r) => toAuditView(r, names)),
      meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    };
  }

  async allAuditLogs(query: ListAuditLogsQuery): Promise<AuditLogView[]> {
    const rows = await this.prisma.activityLog.findMany({
      where: await this.auditWhere(query),
      include,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: AUDIT_CSV_LIMIT,
    });
    const names = await this.userNames(rows);
    return rows.map((r) => toAuditView(r, names));
  }

  /** Names of the accounts that user.* entries are about. */
  private async userNames(rows: Row[]): Promise<Map<string, string>> {
    const ids = [
      ...new Set(
        rows
          .filter((r) => r.entityType === 'user' && r.entityId)
          .map((r) => r.entityId!),
      ),
    ];
    if (ids.length === 0) return new Map();
    const users = await this.prisma.user.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true },
    });
    return new Map(users.map((u) => [u.id, u.name]));
  }
}

function asObject(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function toAuditView(row: Row, names: Map<string, string>): AuditLogView {
  const prefix = row.action.split('.')[0];
  const category = (AUDIT_CATEGORIES as readonly string[]).includes(prefix)
    ? (prefix as AuditCategory)
    : prefix === 'admin'
      ? 'user'
      : null;
  const meta = asObject(row.metadata);
  return {
    id: row.id,
    action: row.action,
    category,
    actor: (row.actor as UserRef | null) ?? null,
    entityType: row.entityType,
    entityId: row.entityId,
    project: row.project,
    summary: describeAudit({
      ...row,
      after: {
        ...(row.entityType === 'user' && row.entityId && names.has(row.entityId)
          ? { name: names.get(row.entityId) }
          : {}),
        ...asObject(row.after),
      },
    }),
    ip: typeof meta.ipAddress === 'string' ? meta.ipAddress : null,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * A readable sentence for an audit entry. Only names and titles are used:
 * never password hashes, tokens or anything secret.
 */
export function describeAudit(
  row: Pick<ActivityLog, 'action' | 'before' | 'after' | 'metadata'>,
): string {
  const meta = asObject(row.metadata);
  const before = asObject(row.before);
  const after = asObject(row.after);
  const person =
    (typeof after.name === 'string' && after.name) ||
    (typeof before.name === 'string' && before.name) ||
    'a user';
  const title = typeof meta.title === 'string' ? `"${meta.title}"` : '';
  switch (row.action) {
    case 'auth.login':
      return 'signed in';
    case 'auth.login_failed':
      return typeof meta.email === 'string'
        ? `failed sign-in for ${meta.email}`
        : 'failed sign-in';
    case 'auth.logout':
      return 'signed out';
    case 'auth.password_changed':
      return meta.wasTemporary
        ? 'replaced their temporary password'
        : 'changed their password';
    case 'auth.refresh_token_reuse':
      return 'a used sign-in session was presented again; all sessions for the account were signed out';
    case 'admin.bootstrapped':
      return `created the Admin account for ${person}`;
    case 'user.created':
      return `created the account for ${person}`;
    case 'user.updated':
      return `updated ${person}'s account`;
    case 'user.profile_updated':
      return 'updated their profile';
    case 'user.deactivated':
      return `deactivated ${person}`;
    case 'user.reactivated':
      return `reactivated ${person}`;
    case 'user.credentials_reset':
      return meta.via === 'cli'
        ? `reset ${person}'s password from the server command line`
        : `issued a temporary password for ${person}`;
    case 'work_log.deleted':
      return 'deleted a work log';
    case 'attachment.deleted':
      return typeof meta.name === 'string'
        ? `deleted the file "${meta.name}"`
        : 'deleted a file';
    case 'message.deleted':
      return 'deleted a message';
    case 'announcement.created':
      return `created the announcement ${title}`.trim();
    case 'announcement.updated':
      return `updated the announcement ${title}`.trim();
    case 'announcement.published':
      return `published the announcement ${title}`.trim();
    case 'announcement.archived':
      return `archived the announcement ${title}`.trim();
    case 'announcement.deleted':
      return `deleted the announcement ${title}`.trim();
    case 'meeting.created':
      return `scheduled the meeting ${title}`.trim();
    case 'meeting.updated':
      return `changed the meeting ${title}`.trim();
    case 'meeting.cancelled':
      return `cancelled the meeting ${title}`.trim();
    case 'settings.updated': {
      const fields = Array.isArray(meta.fields)
        ? (meta.fields as string[])
        : [];
      const parts: string[] = [];
      if (fields.includes('organizationName')) {
        parts.push(
          `renamed the organisation to "${String(after.organizationName)}"`,
        );
      }
      if (fields.includes('defaultTimezone')) {
        parts.push(`set the timezone to ${String(after.defaultTimezone)}`);
      }
      return parts.join(' and ') || 'updated the settings';
    }
    default:
      return describe(row);
  }
}
