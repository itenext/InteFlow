import { Injectable } from '@nestjs/common';
import { MAX_MENTIONS, type UserRef } from '@inteflow/shared';
import { PrismaService } from '../database/prisma.service.js';

/**
 * @mentions in messages and task comments. The browser says whom it
 * mentioned; the server keeps only people who can read the place the text
 * was written in, so a mention never leaks a private conversation or task.
 */
@Injectable()
export class MentionsService {
  constructor(private readonly prisma: PrismaService) {}

  /** The mentioned ids that are allowed here, without duplicates or the writer. */
  filter(
    requested: string[] | undefined,
    allowed: Iterable<string>,
    actorId: string,
  ): string[] {
    if (!requested?.length) return [];
    const ok = new Set(allowed);
    return [...new Set(requested)]
      .filter((id) => id !== actorId && ok.has(id))
      .slice(0, MAX_MENTIONS);
  }

  /** Names for a set of mentioned ids, looked up once per list. */
  async names(ids: string[]): Promise<Map<string, string>> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return new Map();
    const users = await this.prisma.user.findMany({
      where: { id: { in: unique } },
      select: { id: true, name: true },
    });
    return new Map(users.map((u) => [u.id, u.name]));
  }

  refs(
    ids: string[],
    names: Map<string, string>,
  ): Pick<UserRef, 'id' | 'name'>[] {
    return ids.flatMap((id) => {
      const name = names.get(id);
      return name ? [{ id, name }] : [];
    });
  }
}
