import { Injectable } from '@nestjs/common';
import {
  SEARCH_LIMIT_ALL,
  SEARCH_LIMIT_ONE,
  searchSnippet,
  searchTerms,
  type DocSearchHit,
  type MeetingSearchHit,
  type MessageSearchHit,
  type ProjectSearchHit,
  type SearchKind,
  type SearchResults,
  type TaskSearchHit,
} from '@inteflow/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import { ConversationAccessService } from '../collaboration/conversation-access.service.js';
import { DocsService } from '../docs/docs.service.js';
import { MeetingsService } from '../meetings/meetings.service.js';
import { ProjectAccessService } from '../projects/project-access.service.js';
import { TaskAccessService } from '../tasks/task-access.service.js';
import { REF_PATTERN } from '../tasks/task.mapper.js';

/** Candidates read per kind before the best ones are picked. */
const CANDIDATES_PER_RESULT = 4;

const projectRef = { select: { id: true, key: true, name: true } } as const;

/**
 * Case-insensitive "contains" on one column. Prisma passes % and _ through
 * to ILIKE as wildcards, so they (and the escape character) are escaped.
 */
const has = (term: string) => ({
  contains: term.replace(/[\\%_]/g, (c) => `\\${c}`),
  mode: 'insensitive' as const,
});

/**
 * Every term must appear in at least one of the fields (in any order), so
 * "login bug" finds "Bug on the login page".
 */
function allTerms<W>(terms: string[], fields: (term: string) => W[]) {
  return { AND: terms.map((term) => ({ OR: fields(term) })) };
}

/** Whether every term appears in the text (for ranking title matches first). */
const containsAll = (text: string, terms: string[]) => {
  const lower = text.toLowerCase();
  return terms.every((t) => lower.includes(t));
};

/** Title matches first, otherwise keep the order (newest first). */
function best<T>(
  rows: T[],
  title: (row: T) => string,
  terms: string[],
  limit: number,
) {
  return rows
    .map((row, i) => ({ row, i, hit: containsAll(title(row), terms) }))
    .sort((a, b) => Number(b.hit) - Number(a.hit) || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.row);
}

/**
 * Global search (Ctrl+K). The one rule: a person finds only what they could
 * already open. Each kind reuses the visibility rule of its own feature:
 * - projects and tasks: the Admin, and current members of the project;
 * - messages: direct conversations they are in, and project conversations
 *   of projects they can see (deleted messages are never found);
 * - docs: pages of projects they can see (deleted pages are never found);
 * - meetings: the organizer, the people invited, and the Admin.
 */
@Injectable()
export class SearchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projects: ProjectAccessService,
    private readonly tasks: TaskAccessService,
    private readonly conversations: ConversationAccessService,
    private readonly docs: DocsService,
    private readonly meetings: MeetingsService,
  ) {}

  async search(
    actor: AuthUser,
    query: string,
    kind?: SearchKind,
  ): Promise<SearchResults> {
    const terms = searchTerms(query);
    const limit = kind ? SEARCH_LIMIT_ONE : SEARCH_LIMIT_ALL;
    const wants = (k: SearchKind) => !kind || kind === k;
    const none = Promise.resolve([]);
    const [projects, tasks, messages, docs, meetings] = await Promise.all([
      wants('projects') ? this.findProjects(actor, terms, limit) : none,
      wants('tasks') ? this.findTasks(actor, query, terms, limit) : none,
      wants('messages') ? this.findMessages(actor, terms, limit) : none,
      wants('docs') ? this.findDocs(actor, terms, limit) : none,
      wants('meetings') ? this.findMeetings(actor, terms, limit) : none,
    ]);
    return { query, projects, tasks, messages, docs, meetings };
  }

  private async findProjects(
    actor: AuthUser,
    terms: string[],
    limit: number,
  ): Promise<ProjectSearchHit[]> {
    const rows = await this.prisma.project.findMany({
      where: {
        AND: [
          this.projects.visibleWhere(actor),
          allTerms<Prisma.ProjectWhereInput>(terms, (t) => [
            { name: has(t) },
            { key: has(t) },
            { description: has(t) },
          ]),
        ],
      },
      select: { id: true, key: true, name: true, archivedAt: true },
      // Archived projects last, then the most recently changed.
      orderBy: [
        { archivedAt: { sort: 'desc', nulls: 'first' } },
        { updatedAt: 'desc' },
      ],
      take: limit * CANDIDATES_PER_RESULT,
    });
    return best(rows, (p) => `${p.name} ${p.key}`, terms, limit).map((p) => ({
      id: p.id,
      key: p.key,
      name: p.name,
      archived: p.archivedAt !== null,
    }));
  }

  private async findTasks(
    actor: AuthUser,
    query: string,
    terms: string[],
    limit: number,
  ): Promise<TaskSearchHit[]> {
    // "WEB-12" finds that task directly.
    const ref = query.trim().toUpperCase().match(REF_PATTERN);
    const words = allTerms<Prisma.TaskWhereInput>(terms, (t) => [
      { title: has(t) },
      { description: has(t) },
    ]);
    const rows = await this.prisma.task.findMany({
      where: {
        AND: [
          this.tasks.visibleWhere(actor),
          ref
            ? {
                OR: [
                  words,
                  { number: Number(ref[2]), project: { key: ref[1] } },
                ],
              }
            : words,
        ],
      },
      select: {
        id: true,
        number: true,
        title: true,
        status: true,
        project: projectRef,
      },
      orderBy: { updatedAt: 'desc' },
      take: limit * CANDIDATES_PER_RESULT,
    });
    const refOf = (t: (typeof rows)[number]) => `${t.project.key}-${t.number}`;
    const exact = ref ? `${ref[1]}-${Number(ref[2])}` : null;
    const ranked = [
      ...rows.filter((t) => refOf(t) === exact),
      ...best(
        rows.filter((t) => refOf(t) !== exact),
        (t) => t.title,
        terms,
        limit,
      ),
    ].slice(0, limit);
    return ranked.map((t) => ({
      id: t.id,
      ref: refOf(t),
      title: t.title,
      status: t.status,
      project: t.project,
    }));
  }

  private async findMessages(
    actor: AuthUser,
    terms: string[],
    limit: number,
  ): Promise<MessageSearchHit[]> {
    const rows = await this.prisma.message.findMany({
      where: {
        AND: [
          { deletedAt: null },
          { conversation: this.conversations.visibleWhere(actor) },
          allTerms<Prisma.MessageWhereInput>(terms, (t) => [{ body: has(t) }]),
        ],
      },
      select: {
        id: true,
        conversationId: true,
        parentId: true,
        body: true,
        createdAt: true,
        sender: { select: { id: true, name: true } },
        conversation: {
          select: {
            type: true,
            project: { select: { name: true } },
            members: { select: { user: { select: { id: true, name: true } } } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    return rows.map((m) => {
      const direct = m.conversation.type === 'DIRECT';
      const other = m.conversation.members.find((x) => x.user.id !== actor.id);
      return {
        id: m.id,
        conversationId: m.conversationId,
        where: direct
          ? (other?.user.name ?? 'Direct message')
          : (m.conversation.project?.name ?? 'Project'),
        direct,
        inThread: m.parentId !== null,
        sender: m.sender,
        snippet: searchSnippet(m.body, terms),
        createdAt: m.createdAt.toISOString(),
      };
    });
  }

  private async findDocs(
    actor: AuthUser,
    terms: string[],
    limit: number,
  ): Promise<DocSearchHit[]> {
    const rows = await this.prisma.docPage.findMany({
      where: {
        AND: [
          this.docs.visibleWhere(actor),
          allTerms<Prisma.DocPageWhereInput>(terms, (t) => [
            { title: has(t) },
            { body: has(t) },
          ]),
        ],
      },
      select: {
        id: true,
        title: true,
        body: true,
        updatedAt: true,
        project: projectRef,
      },
      orderBy: { updatedAt: 'desc' },
      take: limit * CANDIDATES_PER_RESULT,
    });
    return best(rows, (d) => d.title, terms, limit).map((d) => ({
      id: d.id,
      title: d.title,
      project: d.project,
      snippet: terms.some((t) => d.body.toLowerCase().includes(t))
        ? searchSnippet(d.body, terms)
        : '',
      updatedAt: d.updatedAt.toISOString(),
    }));
  }

  private async findMeetings(
    actor: AuthUser,
    terms: string[],
    limit: number,
  ): Promise<MeetingSearchHit[]> {
    const rows = await this.prisma.meeting.findMany({
      where: {
        AND: [
          this.meetings.visibleWhere(actor),
          allTerms<Prisma.MeetingWhereInput>(terms, (t) => [
            { title: has(t) },
            { agenda: has(t) },
            { minutes: has(t) },
          ]),
        ],
      },
      select: {
        id: true,
        title: true,
        startsAt: true,
        cancelledAt: true,
        project: projectRef,
      },
      orderBy: { startsAt: 'desc' },
      take: limit * CANDIDATES_PER_RESULT,
    });
    return best(rows, (m) => m.title, terms, limit).map((m) => ({
      id: m.id,
      title: m.title,
      startsAt: m.startsAt.toISOString(),
      cancelled: m.cancelledAt !== null,
      project: m.project,
    }));
  }
}
