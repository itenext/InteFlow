import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DOC_MAX_DEPTH,
  type DocPageView,
  type DocRevisionSummary,
  type DocRevisionView,
  type DocTreeItem,
  type MentionCandidate,
  type UserRef,
} from '@inteflow/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import { AuditService } from '../common/audit/audit.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import { MentionsService } from '../notifications/mentions.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { ProjectAccessService } from '../projects/project-access.service.js';
import { userRefSelect } from '../projects/project.mapper.js';
import type { CreateDocDto, UpdateDocDto } from './dto/doc.dto.js';

const NOT_FOUND = 'Page not found.';
const CONFLICT =
  'Someone saved this page after you opened it. Copy your changes, reload the page and apply them again.';

const pageInclude = {
  project: { select: { id: true, key: true, name: true, archivedAt: true } },
  createdBy: userRefSelect,
  updatedBy: userRefSelect,
  _count: { select: { children: { where: { deletedAt: null } } } },
} satisfies Prisma.DocPageInclude;
type PageRow = Prisma.DocPageGetPayload<{ include: typeof pageInclude }>;

/**
 * Project docs (a wiki): Markdown pages in a tree, per project. The one
 * place for their rules:
 * - whoever can see the project reads and edits its pages; nobody else
 *   learns they exist (404);
 * - pages of an archived project are read-only;
 * - every save is kept (append-only history) and a save based on an older
 *   version is refused, so two people never overwrite each other silently;
 * - the author or the Admin deletes a page, once it has no sub-pages.
 */
@Injectable()
export class DocsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projects: ProjectAccessService,
    private readonly mentions: MentionsService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  async tree(actor: AuthUser, projectId: string): Promise<DocTreeItem[]> {
    await this.projects.getVisible(actor, projectId);
    const rows = await this.prisma.docPage.findMany({
      where: { projectId, deletedAt: null },
      select: {
        id: true,
        parentId: true,
        title: true,
        updatedAt: true,
        updatedBy: userRefSelect,
      },
      orderBy: [{ title: 'asc' }, { createdAt: 'asc' }],
    });
    return rows.map((r) => ({
      id: r.id,
      parentId: r.parentId,
      title: r.title,
      updatedAt: r.updatedAt.toISOString(),
      updatedBy: r.updatedBy as UserRef,
    }));
  }

  /** Who can be @mentioned in a project's pages. */
  async people(
    actor: AuthUser,
    projectId: string,
  ): Promise<MentionCandidate[]> {
    await this.projects.getVisible(actor, projectId);
    return this.projectPeople(projectId);
  }

  async create(
    actor: AuthUser,
    projectId: string,
    dto: CreateDocDto,
  ): Promise<DocPageView> {
    const project = await this.projects.getVisible(actor, projectId);
    this.assertWritable(project);
    if (dto.parentId) {
      const parent = await this.prisma.docPage.findFirst({
        where: { id: dto.parentId, projectId, deletedAt: null },
        select: { id: true },
      });
      if (!parent) throw new NotFoundException('Parent page not found.');
      if ((await this.depth(dto.parentId)) >= DOC_MAX_DEPTH) {
        throw new BadRequestException(
          `Pages nest at most ${DOC_MAX_DEPTH} levels deep.`,
        );
      }
    }
    const body = dto.body ?? '';
    const mentionIds = await this.allowedMentions(
      actor,
      projectId,
      dto.mentionIds,
    );
    const page = await this.prisma.$transaction(async (tx) => {
      const created = await tx.docPage.create({
        data: {
          projectId,
          parentId: dto.parentId ?? null,
          title: dto.title,
          body,
          mentionIds,
          createdById: actor.id,
          updatedById: actor.id,
        },
      });
      await tx.docRevision.create({
        data: {
          pageId: created.id,
          version: 1,
          title: created.title,
          body,
          editedById: actor.id,
        },
      });
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'doc.created',
          entityType: 'doc_page',
          entityId: created.id,
          projectId,
          metadata: { title: created.title },
        },
        tx,
      );
      return created;
    });
    await this.notifyMentions(actor, page, mentionIds, project.key);
    return this.findOne(actor, page.id);
  }

  async findOne(actor: AuthUser, id: string): Promise<DocPageView> {
    const row = await this.requireVisible(actor, id);
    return this.toView(actor, row);
  }

  async update(
    actor: AuthUser,
    id: string,
    dto: UpdateDocDto,
  ): Promise<DocPageView> {
    const page = await this.requireVisible(actor, id);
    this.assertWritable(page.project);
    if (dto.version !== page.version) throw new ConflictException(CONFLICT);
    const title = dto.title ?? page.title;
    const body = dto.body ?? page.body;
    const mentionIds =
      dto.mentionIds !== undefined || dto.body !== undefined
        ? await this.allowedMentions(actor, page.projectId, dto.mentionIds)
        : page.mentionIds;
    if (title === page.title && body === page.body) {
      return this.toView(actor, page);
    }
    await this.save(actor, page, { title, body, mentionIds });
    const before = new Set(page.mentionIds);
    await this.notifyMentions(
      actor,
      { id, title },
      mentionIds.filter((m) => !before.has(m)),
      page.project.key,
    );
    return this.findOne(actor, id);
  }

  async revisions(actor: AuthUser, id: string): Promise<DocRevisionSummary[]> {
    await this.requireVisible(actor, id);
    const rows = await this.prisma.docRevision.findMany({
      where: { pageId: id },
      select: {
        version: true,
        title: true,
        createdAt: true,
        editedBy: userRefSelect,
      },
      orderBy: { version: 'desc' },
      take: 200,
    });
    return rows.map((r) => ({
      version: r.version,
      title: r.title,
      editedBy: r.editedBy as UserRef,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  async revision(
    actor: AuthUser,
    id: string,
    version: number,
  ): Promise<DocRevisionView> {
    await this.requireVisible(actor, id);
    const row = await this.prisma.docRevision.findUnique({
      where: { pageId_version: { pageId: id, version } },
      include: { editedBy: userRefSelect },
    });
    if (!row) throw new NotFoundException('Version not found.');
    return {
      version: row.version,
      title: row.title,
      body: row.body,
      editedBy: row.editedBy as UserRef,
      createdAt: row.createdAt.toISOString(),
    };
  }

  /** Brings an earlier version back as a new version (history is kept). */
  async restore(
    actor: AuthUser,
    id: string,
    version: number,
  ): Promise<DocPageView> {
    const page = await this.requireVisible(actor, id);
    this.assertWritable(page.project);
    const old = await this.prisma.docRevision.findUnique({
      where: { pageId_version: { pageId: id, version } },
    });
    if (!old) throw new NotFoundException('Version not found.');
    if (old.title === page.title && old.body === page.body) {
      return this.toView(actor, page);
    }
    // Mentions follow the text, still limited to people of the project.
    const people = new Set(
      (await this.projectPeople(page.projectId)).map((p) => p.id),
    );
    const mentionIds = (
      await this.prisma.user.findMany({
        where: { id: { in: [...people] } },
        select: { id: true, name: true },
      })
    )
      .filter((u) => old.body.includes(`@${u.name}`))
      .map((u) => u.id);
    await this.save(
      actor,
      page,
      { title: old.title, body: old.body, mentionIds },
      { restoredFrom: version },
    );
    return this.findOne(actor, id);
  }

  /** Author or Admin; only a page without sub-pages. Kept, hidden. */
  async remove(actor: AuthUser, id: string): Promise<void> {
    const page = await this.requireVisible(actor, id);
    this.assertWritable(page.project);
    if (page.createdById !== actor.id && actor.role !== 'ADMIN') {
      throw new ForbiddenException(
        'Only the author of the page or the Admin can delete it.',
      );
    }
    if (page._count.children > 0) {
      throw new BadRequestException('Delete its sub-pages first.');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.docPage.update({
        where: { id },
        data: { deletedAt: new Date(), deletedById: actor.id },
      });
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'doc.deleted',
          entityType: 'doc_page',
          entityId: id,
          projectId: page.projectId,
          metadata: { title: page.title },
        },
        tx,
      );
    });
  }

  /** Pages this user may read: not deleted, in a project they can see. */
  visibleWhere(actor: AuthUser): Prisma.DocPageWhereInput {
    return { deletedAt: null, project: this.projects.visibleWhere(actor) };
  }

  // -------------------------------------------------------------------------

  private async requireVisible(actor: AuthUser, id: string) {
    const page = await this.prisma.docPage.findFirst({
      where: { id, ...this.visibleWhere(actor) },
      include: pageInclude,
    });
    if (!page) throw new NotFoundException(NOT_FOUND);
    return page;
  }

  private assertWritable(project: { archivedAt: Date | null }): void {
    if (project.archivedAt) {
      throw new BadRequestException(
        'This project is archived. Its pages are read-only.',
      );
    }
  }

  /** Saves a new version, refusing it if someone saved in between. */
  private async save(
    actor: AuthUser,
    page: PageRow,
    next: { title: string; body: string; mentionIds: string[] },
    restored?: { restoredFrom: number },
  ): Promise<void> {
    const version = page.version + 1;
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.docPage.updateMany({
        where: { id: page.id, version: page.version, deletedAt: null },
        data: { ...next, version, updatedById: actor.id },
      });
      if (claimed.count === 0) throw new ConflictException(CONFLICT);
      await tx.docRevision.create({
        data: {
          pageId: page.id,
          version,
          title: next.title,
          body: next.body,
          editedById: actor.id,
        },
      });
      if (restored) {
        await this.audit.record(
          {
            actorId: actor.id,
            action: 'doc.restored',
            entityType: 'doc_page',
            entityId: page.id,
            projectId: page.projectId,
            metadata: { title: next.title, ...restored },
          },
          tx,
        );
      }
    });
  }

  /** Levels from the top down to this page (a top page is 1). */
  private async depth(pageId: string): Promise<number> {
    let level = 0;
    let current: string | null = pageId;
    while (current && level <= DOC_MAX_DEPTH) {
      level += 1;
      const row: { parentId: string | null } | null =
        await this.prisma.docPage.findUnique({
          where: { id: current },
          select: { parentId: true },
        });
      current = row?.parentId ?? null;
    }
    return level;
  }

  private async path(page: {
    parentId: string | null;
  }): Promise<{ id: string; title: string }[]> {
    const path: { id: string; title: string }[] = [];
    let current = page.parentId;
    while (current && path.length < DOC_MAX_DEPTH) {
      const row: {
        id: string;
        title: string;
        parentId: string | null;
      } | null = await this.prisma.docPage.findUnique({
        where: { id: current },
        select: { id: true, title: true, parentId: true },
      });
      if (!row) break;
      path.unshift({ id: row.id, title: row.title });
      current = row.parentId;
    }
    return path;
  }

  private projectPeople(projectId: string): Promise<MentionCandidate[]> {
    return this.prisma.user.findMany({
      where: {
        isActive: true,
        OR: [
          { role: 'ADMIN' },
          { projectMemberships: { some: { projectId, removedAt: null } } },
        ],
      },
      select: { id: true, name: true, role: true },
      orderBy: { name: 'asc' },
    });
  }

  private async allowedMentions(
    actor: AuthUser,
    projectId: string,
    requested: string[] | undefined,
  ): Promise<string[]> {
    if (!requested?.length) return [];
    const people = await this.projectPeople(projectId);
    return this.mentions.filter(
      requested,
      people.map((p) => p.id),
      actor.id,
    );
  }

  private async notifyMentions(
    actor: AuthUser,
    page: { id: string; title: string },
    userIds: string[],
    projectKey: string,
  ): Promise<void> {
    if (userIds.length === 0) return;
    await this.notifications.notify({
      userIds,
      type: 'MENTIONED',
      entityType: 'DOC',
      entityId: page.id,
      title: `${actor.name} mentioned you in "${page.title}" (${projectKey} docs)`,
      actorId: actor.id,
    });
  }

  private async toView(actor: AuthUser, row: PageRow): Promise<DocPageView> {
    const [path, names] = await Promise.all([
      this.path(row),
      this.mentions.names(row.mentionIds),
    ]);
    const writable = row.project.archivedAt === null;
    return {
      id: row.id,
      project: {
        id: row.project.id,
        key: row.project.key,
        name: row.project.name,
        archived: !writable,
      },
      parentId: row.parentId,
      path,
      title: row.title,
      body: row.body,
      mentions: this.mentions.refs(row.mentionIds, names),
      version: row.version,
      createdBy: row.createdBy as UserRef,
      createdAt: row.createdAt.toISOString(),
      updatedBy: row.updatedBy as UserRef,
      updatedAt: row.updatedAt.toISOString(),
      canEdit: writable,
      canDelete:
        writable &&
        row._count.children === 0 &&
        (row.createdById === actor.id || actor.role === 'ADMIN'),
      canAddChild: writable && path.length + 1 < DOC_MAX_DEPTH,
    };
  }
}
