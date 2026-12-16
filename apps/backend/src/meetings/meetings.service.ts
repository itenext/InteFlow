import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  MEETING_MAX_HOURS,
  type MeetingActionItemView,
  type MeetingDetail,
  type MeetingSummary,
  type MentionCandidate,
  type UserRef,
} from '@inteflow/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import { AuditService } from '../common/audit/audit.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { ProjectAccessService } from '../projects/project-access.service.js';
import {
  fromDbDate,
  toDbDate,
  userRefSelect,
} from '../projects/project.mapper.js';
import { OrgClockService } from '../tasks/org-clock.service.js';
import { TasksService } from '../tasks/tasks.service.js';
import type {
  CreateActionItemDto,
  CreateMeetingDto,
  ListMeetingsQuery,
  UpdateMeetingDto,
} from './dto/meeting.dto.js';

const NOT_FOUND = 'Meeting not found.';
const HOUR_MS = 60 * 60 * 1000;
/** A meeting cannot be put further in the past than this (clock drift). */
const PAST_GRACE_MS = 5 * 60 * 1000;
const MAX_CALENDAR_DAYS = 62;

const include = {
  project: { select: { id: true, key: true, name: true, archivedAt: true } },
  organizer: userRefSelect,
  attendees: {
    include: { user: userRefSelect },
    orderBy: { user: { name: 'asc' } },
  },
  _count: { select: { actionItems: true } },
} satisfies Prisma.MeetingInclude;
type MeetingRow = Prisma.MeetingGetPayload<{ include: typeof include }>;

const detailInclude = {
  ...include,
  minutesUpdatedBy: userRefSelect,
  actionItems: {
    include: {
      assignee: userRefSelect,
      createdBy: userRefSelect,
      task: {
        select: { id: true, number: true, project: { select: { key: true } } },
      },
    },
    orderBy: { createdAt: 'asc' },
  },
} satisfies Prisma.MeetingInclude;
type MeetingDetailRow = Prisma.MeetingGetPayload<{
  include: typeof detailInclude;
}>;

/**
 * Meetings with a pasted video link (Google Meet, Zoom, Teams...). The one
 * place for their rules:
 * - visible to the organizer, the attendees and the Admin (others get 404);
 * - anyone can organize; a project meeting can only invite people who can
 *   see the project (the Admin and its current members);
 * - the organizer or the Admin edits and cancels;
 * - organizer, attendees and Admin keep the minutes and action items;
 * - only the Admin turns an action item into a task (tasks are Admin-made).
 */
@Injectable()
export class MeetingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projects: ProjectAccessService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly clock: OrgClockService,
    private readonly tasks: TasksService,
  ) {}

  visibleWhere(actor: AuthUser): Prisma.MeetingWhereInput {
    if (actor.role === 'ADMIN') return {};
    return {
      OR: [
        { organizerId: actor.id },
        { attendees: { some: { userId: actor.id } } },
      ],
    };
  }

  async list(
    actor: AuthUser,
    query: ListMeetingsQuery,
  ): Promise<MeetingSummary[]> {
    const now = new Date();
    let where: Prisma.MeetingWhereInput;
    let orderBy: Prisma.MeetingOrderByWithRelationInput;
    if (query.from || query.to) {
      if (!query.from || !query.to) {
        throw new BadRequestException('Give both "from" and "to".');
      }
      const from = new Date(query.from);
      const to = new Date(query.to);
      const days = (to.getTime() - from.getTime()) / 86_400_000;
      if (days < 0 || days > MAX_CALENDAR_DAYS) {
        throw new BadRequestException(
          `Choose a range of up to ${MAX_CALENDAR_DAYS} days, "from" first.`,
        );
      }
      where = { startsAt: { gte: from, lte: to } };
      orderBy = { startsAt: 'asc' };
    } else if (query.range === 'past') {
      where = { endsAt: { lt: now } };
      orderBy = { startsAt: 'desc' };
    } else {
      where = { endsAt: { gte: now } };
      orderBy = { startsAt: 'asc' };
    }
    const rows = await this.prisma.meeting.findMany({
      where: { AND: [where, this.visibleWhere(actor)] },
      include,
      orderBy,
      take: 200,
    });
    return rows.map((r) => this.toSummary(actor, r));
  }

  async findOne(actor: AuthUser, id: string): Promise<MeetingDetail> {
    const row = await this.prisma.meeting.findFirst({
      where: { id, ...this.visibleWhere(actor) },
      include: detailInclude,
    });
    if (!row) throw new NotFoundException(NOT_FOUND);
    return this.toDetail(actor, row);
  }

  /** Who can be invited (or given an action item): see the class comment. */
  async people(
    actor: AuthUser,
    projectId: string | null | undefined,
  ): Promise<MentionCandidate[]> {
    if (projectId) await this.projects.getVisible(actor, projectId);
    return this.eligible(projectId ?? null);
  }

  async create(actor: AuthUser, dto: CreateMeetingDto): Promise<MeetingDetail> {
    const projectId = dto.projectId ?? null;
    if (projectId) {
      await this.projects.getVisible(actor, projectId);
      await this.projects.getEditable(projectId);
    }
    const { startsAt, endsAt } = this.checkTimes(dto.startsAt, dto.endsAt);
    const attendeeIds = await this.checkAttendees(
      dto.attendeeIds ?? [],
      projectId,
      actor.id,
    );
    const meeting = await this.prisma.$transaction(async (tx) => {
      const created = await tx.meeting.create({
        data: {
          title: dto.title,
          agenda: dto.agenda ?? '',
          projectId,
          startsAt,
          endsAt,
          videoUrl: dto.videoUrl ?? null,
          organizerId: actor.id,
          attendees: { create: attendeeIds.map((userId) => ({ userId })) },
        },
      });
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'meeting.created',
          entityType: 'meeting',
          entityId: created.id,
          // Not in the project's activity feed: meetings are private to
          // the people invited (and the Admin).
          projectId: null,
          metadata: {
            title: created.title,
            projectId,
            attendees: attendeeIds.length,
          },
        },
        tx,
      );
      return created;
    });
    await this.notifyInvited(actor, meeting, attendeeIds);
    return this.findOne(actor, meeting.id);
  }

  async update(
    actor: AuthUser,
    id: string,
    dto: UpdateMeetingDto,
  ): Promise<MeetingDetail> {
    const meeting = await this.requireEditable(actor, id);
    const timesChanged = dto.startsAt !== undefined || dto.endsAt !== undefined;
    const times = timesChanged
      ? this.checkTimes(
          dto.startsAt ?? meeting.startsAt.toISOString(),
          dto.endsAt ?? meeting.endsAt.toISOString(),
        )
      : null;
    const moved =
      times !== null &&
      (times.startsAt.getTime() !== meeting.startsAt.getTime() ||
        times.endsAt.getTime() !== meeting.endsAt.getTime());
    const linkChanged =
      dto.videoUrl !== undefined && (dto.videoUrl ?? null) !== meeting.videoUrl;

    const before = new Set(meeting.attendees.map((a) => a.userId));
    let added: string[] = [];
    let removed: string[] = [];
    if (dto.attendeeIds) {
      const next = await this.checkAttendees(
        dto.attendeeIds,
        meeting.projectId,
        meeting.organizerId,
        before,
      );
      const after = new Set(next);
      added = next.filter((u) => !before.has(u));
      removed = [...before].filter((u) => !after.has(u));
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.meeting.update({
        where: { id },
        data: {
          ...(dto.title !== undefined ? { title: dto.title } : {}),
          ...(dto.agenda !== undefined ? { agenda: dto.agenda } : {}),
          ...(dto.videoUrl !== undefined ? { videoUrl: dto.videoUrl } : {}),
          ...(times ? { startsAt: times.startsAt, endsAt: times.endsAt } : {}),
          // Moved: the "starts soon" reminder goes out again.
          ...(moved ? { reminderSentAt: null } : {}),
        },
      });
      if (removed.length) {
        await tx.meetingAttendee.deleteMany({
          where: { meetingId: id, userId: { in: removed } },
        });
      }
      if (added.length) {
        await tx.meetingAttendee.createMany({
          data: added.map((userId) => ({ meetingId: id, userId })),
        });
      }
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'meeting.updated',
          entityType: 'meeting',
          entityId: id,
          projectId: null,
          metadata: {
            projectId: meeting.projectId,
            title: dto.title ?? meeting.title,
            moved,
            added,
            removed,
          },
        },
        tx,
      );
    });

    const fresh = await this.prisma.meeting.findUniqueOrThrow({
      where: { id },
    });
    if (moved || linkChanged) {
      const kept = [...before].filter((u) => !removed.includes(u));
      await this.notifications.notify({
        userIds: [...kept, meeting.organizerId],
        type: 'MEETING_UPDATED',
        entityType: 'MEETING',
        entityId: id,
        title: moved
          ? `"${fresh.title}" moved to ${await this.when(fresh.startsAt)}`
          : `New link for "${fresh.title}"`,
        actorId: actor.id,
      });
    }
    await this.notifyInvited(actor, fresh, added);
    return this.findOne(actor, id);
  }

  async cancel(actor: AuthUser, id: string): Promise<MeetingDetail> {
    const meeting = await this.requireEditable(actor, id);
    await this.prisma.$transaction(async (tx) => {
      await tx.meeting.update({
        where: { id },
        data: { cancelledAt: new Date() },
      });
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'meeting.cancelled',
          entityType: 'meeting',
          entityId: id,
          projectId: null,
          metadata: { title: meeting.title, projectId: meeting.projectId },
        },
        tx,
      );
    });
    await this.notifications.notify({
      userIds: [...meeting.attendees.map((a) => a.userId), meeting.organizerId],
      type: 'MEETING_CANCELLED',
      entityType: 'MEETING',
      entityId: id,
      title: `Cancelled: "${meeting.title}" on ${await this.when(meeting.startsAt)}`,
      actorId: actor.id,
    });
    return this.findOne(actor, id);
  }

  async respond(
    actor: AuthUser,
    id: string,
    response: 'ACCEPTED' | 'DECLINED',
  ): Promise<MeetingDetail> {
    const meeting = await this.requireVisible(actor, id);
    if (!meeting.attendees.some((a) => a.userId === actor.id)) {
      throw new ForbiddenException('Only invited people can reply.');
    }
    if (meeting.cancelledAt) {
      throw new BadRequestException('This meeting was cancelled.');
    }
    await this.prisma.meetingAttendee.update({
      where: { meetingId_userId: { meetingId: id, userId: actor.id } },
      data: { response, respondedAt: new Date() },
    });
    return this.findOne(actor, id);
  }

  async saveMinutes(
    actor: AuthUser,
    id: string,
    minutes: string,
  ): Promise<MeetingDetail> {
    const meeting = await this.requireVisible(actor, id);
    this.assertCanTakeMinutes(meeting);
    await this.prisma.meeting.update({
      where: { id },
      data: {
        minutes: minutes || null,
        minutesUpdatedAt: new Date(),
        minutesUpdatedById: actor.id,
      },
    });
    return this.findOne(actor, id);
  }

  async addActionItem(
    actor: AuthUser,
    id: string,
    dto: CreateActionItemDto,
  ): Promise<MeetingDetail> {
    const meeting = await this.requireVisible(actor, id);
    this.assertCanTakeMinutes(meeting);
    if (dto.assigneeId) {
      const people = await this.eligible(meeting.projectId);
      if (!people.some((p) => p.id === dto.assigneeId)) {
        throw new BadRequestException(
          'That person cannot be given this action item.',
        );
      }
    }
    await this.prisma.meetingActionItem.create({
      data: {
        meetingId: id,
        text: dto.text,
        assigneeId: dto.assigneeId ?? null,
        dueDate: dto.dueDate ? toDbDate(dto.dueDate) : null,
        createdById: actor.id,
      },
    });
    return this.findOne(actor, id);
  }

  async deleteActionItem(
    actor: AuthUser,
    id: string,
    itemId: string,
  ): Promise<MeetingDetail> {
    const meeting = await this.requireVisible(actor, id);
    const item = await this.prisma.meetingActionItem.findFirst({
      where: { id: itemId, meetingId: id },
    });
    if (!item) throw new NotFoundException('Action item not found.');
    if (item.taskId) {
      throw new BadRequestException(
        'This action item is already a task. Manage it on the task.',
      );
    }
    if (!this.canDeleteItem(actor, meeting, item)) {
      throw new ForbiddenException(
        'Only its author, the organizer or the Admin can delete it.',
      );
    }
    await this.prisma.meetingActionItem.delete({ where: { id: itemId } });
    return this.findOne(actor, id);
  }

  /** Admin: turns an action item into a task (assigned when possible). */
  async createTask(
    actor: AuthUser,
    id: string,
    itemId: string,
    projectIdFromBody: string | undefined,
  ): Promise<MeetingDetail> {
    const meeting = await this.requireVisible(actor, id);
    const item = await this.prisma.meetingActionItem.findFirst({
      where: { id: itemId, meetingId: id },
    });
    if (!item) throw new NotFoundException('Action item not found.');
    if (item.taskId) {
      throw new BadRequestException('This action item is already a task.');
    }
    const projectId = meeting.projectId ?? projectIdFromBody;
    if (!projectId) {
      throw new BadRequestException('Choose the project for the task.');
    }
    // The task goes to the assignee only if they can work on it there.
    const assignable = item.assigneeId
      ? await this.prisma.projectMember.findFirst({
          where: {
            projectId,
            userId: item.assigneeId,
            removedAt: null,
            user: { isActive: true, role: 'MEMBER' },
          },
          select: { userId: true },
        })
      : null;
    const task = await this.tasks.create(actor, {
      projectId,
      title: item.text.slice(0, 200),
      description: `From the meeting "${meeting.title}" on ${await this.when(meeting.startsAt)}.`,
      dueDate: fromDbDate(item.dueDate),
      assigneeIds: assignable ? [assignable.userId] : [],
    });
    const claimed = await this.prisma.meetingActionItem.updateMany({
      where: { id: itemId, taskId: null },
      data: { taskId: task.id },
    });
    if (claimed.count === 0) {
      throw new BadRequestException('This action item is already a task.');
    }
    return this.findOne(actor, id);
  }

  // -------------------------------------------------------------------------

  private async requireVisible(actor: AuthUser, id: string) {
    const meeting = await this.prisma.meeting.findFirst({
      where: { id, ...this.visibleWhere(actor) },
      include: { attendees: true },
    });
    if (!meeting) throw new NotFoundException(NOT_FOUND);
    return meeting;
  }

  private async requireEditable(actor: AuthUser, id: string) {
    const meeting = await this.requireVisible(actor, id);
    if (meeting.organizerId !== actor.id && actor.role !== 'ADMIN') {
      throw new ForbiddenException(
        'Only the organizer or the Admin can change this meeting.',
      );
    }
    if (meeting.cancelledAt) {
      throw new BadRequestException('This meeting was cancelled.');
    }
    return meeting;
  }

  /** Seeing the meeting already means organizer, attendee or Admin. */
  private assertCanTakeMinutes(meeting: { cancelledAt: Date | null }): void {
    if (meeting.cancelledAt) {
      throw new BadRequestException('This meeting was cancelled.');
    }
  }

  private canDeleteItem(
    actor: AuthUser,
    meeting: { organizerId: string },
    item: { createdById: string; taskId: string | null },
  ): boolean {
    return (
      item.taskId === null &&
      (item.createdById === actor.id ||
        meeting.organizerId === actor.id ||
        actor.role === 'ADMIN')
    );
  }

  private checkTimes(startsAtIso: string, endsAtIso: string) {
    const startsAt = new Date(startsAtIso);
    const endsAt = new Date(endsAtIso);
    if (endsAt <= startsAt) {
      throw new BadRequestException('The meeting must end after it starts.');
    }
    if (endsAt.getTime() - startsAt.getTime() > MEETING_MAX_HOURS * HOUR_MS) {
      throw new BadRequestException(
        `A meeting can last at most ${MEETING_MAX_HOURS} hours.`,
      );
    }
    if (startsAt.getTime() < Date.now() - PAST_GRACE_MS) {
      throw new BadRequestException('Choose a start time in the future.');
    }
    return { startsAt, endsAt };
  }

  /**
   * Checks the invite list. `keep` are people already invited: they stay
   * allowed even if they have since lost access (they can be removed).
   */
  private async checkAttendees(
    ids: string[],
    projectId: string | null,
    organizerId: string,
    keep: Set<string> = new Set(),
  ): Promise<string[]> {
    const wanted = [...new Set(ids)].filter((id) => id !== organizerId);
    const allowed = new Set((await this.eligible(projectId)).map((p) => p.id));
    const refused = wanted.filter((id) => !allowed.has(id) && !keep.has(id));
    if (refused.length) {
      throw new BadRequestException(
        projectId
          ? 'Only active people who can see this project can be invited.'
          : 'Only active people can be invited.',
      );
    }
    return wanted;
  }

  private eligible(projectId: string | null): Promise<MentionCandidate[]> {
    return this.prisma.user.findMany({
      where: {
        isActive: true,
        ...(projectId
          ? {
              OR: [
                { role: 'ADMIN' },
                {
                  projectMemberships: {
                    some: { projectId, removedAt: null },
                  },
                },
              ],
            }
          : {}),
      },
      select: { id: true, name: true, role: true },
      orderBy: { name: 'asc' },
    });
  }

  private async notifyInvited(
    actor: AuthUser,
    meeting: { id: string; title: string; startsAt: Date },
    userIds: string[],
  ): Promise<void> {
    if (userIds.length === 0) return;
    await this.notifications.notify({
      userIds,
      type: 'MEETING_INVITED',
      entityType: 'MEETING',
      entityId: meeting.id,
      title: `${actor.name} invited you to "${meeting.title}" on ${await this.when(meeting.startsAt)}`,
      actorId: actor.id,
    });
  }

  /** "Fri 18 Dec, 10:00 am" in the organisation's timezone. */
  async when(date: Date): Promise<string> {
    return formatWhen(date, await this.clock.timezone());
  }

  private toSummary(actor: AuthUser, row: MeetingRow): MeetingSummary {
    const mine = row.attendees.find((a) => a.userId === actor.id);
    return {
      id: row.id,
      title: row.title,
      startsAt: row.startsAt.toISOString(),
      endsAt: row.endsAt.toISOString(),
      videoUrl: row.videoUrl,
      project: row.project
        ? { id: row.project.id, key: row.project.key, name: row.project.name }
        : null,
      organizer: row.organizer as UserRef,
      attendees: row.attendees.map((a) => ({
        user: a.user as UserRef,
        response: a.response,
      })),
      myResponse: mine?.response ?? null,
      cancelled: row.cancelledAt !== null,
      actionItemCount: row._count.actionItems,
    };
  }

  private toDetail(actor: AuthUser, row: MeetingDetailRow): MeetingDetail {
    const cancelled = row.cancelledAt !== null;
    return {
      ...this.toSummary(actor, row),
      agenda: row.agenda,
      minutes: row.minutes,
      minutesUpdatedAt: row.minutesUpdatedAt?.toISOString() ?? null,
      minutesUpdatedBy: (row.minutesUpdatedBy as UserRef | null) ?? null,
      actionItems: row.actionItems.map((item): MeetingActionItemView => ({
        id: item.id,
        text: item.text,
        assignee: (item.assignee as UserRef | null) ?? null,
        dueDate: fromDbDate(item.dueDate),
        task: item.task
          ? {
              id: item.task.id,
              ref: `${item.task.project.key}-${item.task.number}`,
            }
          : null,
        createdBy: item.createdBy as UserRef,
        createdAt: item.createdAt.toISOString(),
        canDelete: !cancelled && this.canDeleteItem(actor, row, item),
      })),
      canEdit:
        !cancelled && (row.organizerId === actor.id || actor.role === 'ADMIN'),
      canTakeMinutes: !cancelled,
      canCreateTasks: actor.role === 'ADMIN',
    };
  }
}

export function formatWhen(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    timeZone,
  }).format(date);
}
