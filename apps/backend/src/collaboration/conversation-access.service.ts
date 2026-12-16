import { Injectable, NotFoundException } from '@nestjs/common';
import type { Conversation, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import { ProjectAccessService } from '../projects/project-access.service.js';

export type ConversationWithContext = Prisma.ConversationGetPayload<{
  include: {
    project: { select: { id: true; key: true; name: true; archivedAt: true } };
    members: {
      include: {
        user: { select: { id: true; name: true; role: true; isActive: true } };
      };
    };
  };
}>;

const include = {
  project: { select: { id: true, key: true, name: true, archivedAt: true } },
  members: {
    include: {
      user: { select: { id: true, name: true, role: true, isActive: true } },
    },
  },
} as const;

const participantSelect = { id: true, name: true, role: true } as const;
export interface Participant {
  id: string;
  name: string;
  role: 'ADMIN' | 'MEMBER';
}

/**
 * The one place that decides who can read a conversation.
 * - DIRECT: only its two people.
 * - PROJECT: whoever can see the project (the Admin and current members).
 * Anyone else gets 404.
 */
@Injectable()
export class ConversationAccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projects: ProjectAccessService,
  ) {}

  visibleWhere(actor: AuthUser): Prisma.ConversationWhereInput {
    return {
      OR: [
        { type: 'DIRECT', members: { some: { userId: actor.id } } },
        { type: 'PROJECT', project: this.projects.visibleWhere(actor) },
      ],
    };
  }

  async getVisible(
    actor: AuthUser,
    conversationId: string,
  ): Promise<ConversationWithContext> {
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, ...this.visibleWhere(actor) },
      include,
    });
    if (!conversation) throw new NotFoundException('Conversation not found.');
    return conversation;
  }

  get include() {
    return include;
  }

  /** Whether new messages may be sent here. */
  canSend(actor: AuthUser, conversation: ConversationWithContext): boolean {
    if (conversation.type === 'PROJECT') {
      return conversation.project?.archivedAt === null;
    }
    return conversation.members.every((m) => m.user.isActive);
  }

  /** Everyone who should receive live events for this conversation. */
  async participants(conversation: Conversation): Promise<Participant[]> {
    if (conversation.type === 'DIRECT') {
      const members = await this.prisma.conversationMember.findMany({
        where: { conversationId: conversation.id, user: { isActive: true } },
        select: { user: { select: participantSelect } },
      });
      return members.map((m) => m.user);
    }
    const [admins, members] = await Promise.all([
      this.prisma.user.findMany({
        where: { role: 'ADMIN', isActive: true },
        select: participantSelect,
      }),
      this.prisma.projectMember.findMany({
        where: {
          projectId: conversation.projectId!,
          removedAt: null,
          user: { isActive: true },
        },
        select: { user: { select: participantSelect } },
      }),
    ]);
    // An Admin who is also listed as a member appears once.
    const seen = new Map<string, Participant>();
    for (const person of [...admins, ...members.map((m) => m.user)]) {
      seen.set(person.id, person);
    }
    return [...seen.values()];
  }
}
