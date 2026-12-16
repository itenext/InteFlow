import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { PrismaService } from '../src/database/prisma.service.js';
import {
  bearer,
  createTestApp,
  createUser,
  login,
  resetDatabase,
  type Session,
} from './helpers.js';

interface Person {
  id: string;
  name: string;
  session: Session;
}

describe('Project docs (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let admin: Person;
  let alice: Person;
  let bob: Person;
  let outsider: Person;
  let projectId: string;
  const http = () => request(app.getHttpServer());

  const person = async (role: 'ADMIN' | 'MEMBER' = 'MEMBER') => {
    const user = await createUser(prisma, { role });
    return {
      id: user.id,
      name: user.name,
      session: await login(app, user.email),
    };
  };

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    admin = await person('ADMIN');
    alice = await person();
    bob = await person();
    outsider = await person();
    const p = await http()
      .post('/api/v1/projects')
      .set(bearer(admin.session))
      .send({
        name: 'Website',
        key: 'WEB',
        ownerId: admin.id,
        memberIds: [alice.id, bob.id],
      })
      .expect(201);
    projectId = p.body.data.id;
  });

  afterAll(async () => {
    await app.close();
  });

  const create = (who: Person, body: object, status = 201) =>
    http()
      .post(`/api/v1/projects/${projectId}/docs`)
      .set(bearer(who.session))
      .send(body)
      .expect(status);

  const mentions = async (who: Person) =>
    (
      (
        await http()
          .get('/api/v1/notifications')
          .set(bearer(who.session))
          .expect(200)
      ).body.data as { type: string }[]
    ).filter((n) => n.type === 'MENTIONED');

  it('lets project people write pages, keeps others out', async () => {
    const page = (
      await create(alice, {
        title: 'Onboarding',
        body: `# Welcome\n\nAsk @${bob.name} or @${outsider.name}.`,
        mentionIds: [bob.id, outsider.id],
      })
    ).body.data;
    expect(page).toMatchObject({
      title: 'Onboarding',
      version: 1,
      project: { key: 'WEB' },
      canEdit: true,
      canDelete: true,
    });
    // Only people who can see the project can be mentioned.
    expect(page.mentions.map((m: { id: string }) => m.id)).toEqual([bob.id]);
    expect(await mentions(bob)).toHaveLength(1);
    expect(await mentions(outsider)).toHaveLength(0);

    await http()
      .get(`/api/v1/docs/${page.id}`)
      .set(bearer(outsider.session))
      .expect(404);
    await http()
      .get(`/api/v1/projects/${projectId}/docs`)
      .set(bearer(outsider.session))
      .expect(404);
    await create(outsider, { title: 'Sneaky' }, 404);

    const child = (await create(bob, { title: 'Accounts', parentId: page.id }))
      .body.data;
    expect(child.path).toEqual([{ id: page.id, title: 'Onboarding' }]);
    const grandchild = (
      await create(bob, { title: 'Email', parentId: child.id })
    ).body.data;
    expect(grandchild.canAddChild).toBe(false);
    await create(bob, { title: 'Too deep', parentId: grandchild.id }, 400);

    const tree = await http()
      .get(`/api/v1/projects/${projectId}/docs`)
      .set(bearer(admin.session))
      .expect(200);
    expect(tree.body.data).toHaveLength(3);
    // Creating pages shows in the project's activity.
    const activity = await http()
      .get(`/api/v1/projects/${projectId}/activity`)
      .set(bearer(bob.session))
      .expect(200);
    expect(JSON.stringify(activity.body.data)).toContain(
      'created the page \\"Onboarding\\"',
    );
  });

  it('keeps every version, refuses stale saves and restores', async () => {
    const page = (await create(alice, { title: 'Plan', body: 'v1' })).body.data;
    const url = `/api/v1/docs/${page.id}`;
    const saved = await http()
      .patch(url)
      .set(bearer(bob.session))
      .send({ version: 1, body: 'v2' })
      .expect(200);
    expect(saved.body.data).toMatchObject({
      version: 2,
      body: 'v2',
      updatedBy: { id: bob.id },
    });
    // Alice still has version 1 open: her save is refused, not lost.
    await http()
      .patch(url)
      .set(bearer(alice.session))
      .send({ version: 1, body: 'v2 from alice' })
      .expect(409);
    // Saving without changes adds no version.
    const same = await http()
      .patch(url)
      .set(bearer(alice.session))
      .send({ version: 2, body: 'v2' })
      .expect(200);
    expect(same.body.data.version).toBe(2);

    const history = await http()
      .get(`${url}/revisions`)
      .set(bearer(alice.session))
      .expect(200);
    expect(
      history.body.data.map((r: { version: number }) => r.version),
    ).toEqual([2, 1]);
    const v1 = await http()
      .get(`${url}/revisions/1`)
      .set(bearer(alice.session))
      .expect(200);
    expect(v1.body.data.body).toBe('v1');
    const restored = await http()
      .post(`${url}/restore`)
      .set(bearer(alice.session))
      .send({ version: 1 })
      .expect(200);
    expect(restored.body.data).toMatchObject({ version: 3, body: 'v1' });
    await http()
      .get(`${url}/revisions/9`)
      .set(bearer(alice.session))
      .expect(404);

    // History cannot be rewritten, even directly in the database.
    await expect(
      prisma.docRevision.updateMany({
        where: { pageId: page.id },
        data: { body: 'changed' },
      }),
    ).rejects.toThrow();
  });

  it('notifies only newly mentioned people on edits', async () => {
    const page = (
      await create(alice, {
        title: 'Notes',
        body: `@${bob.name}`,
        mentionIds: [bob.id],
      })
    ).body.data;
    await http()
      .patch(`/api/v1/docs/${page.id}`)
      .set(bearer(alice.session))
      .send({
        version: 1,
        body: `@${bob.name} and @${admin.name}`,
        mentionIds: [bob.id, admin.id],
      })
      .expect(200);
    expect(await mentions(bob)).toHaveLength(1);
    expect(await mentions(admin)).toHaveLength(1);
  });

  it('lets the author or Admin delete, and freezes archived projects', async () => {
    const page = (await create(alice, { title: 'Draft' })).body.data;
    const child = (await create(alice, { title: 'Part', parentId: page.id }))
      .body.data;
    await http()
      .delete(`/api/v1/docs/${child.id}`)
      .set(bearer(bob.session))
      .expect(403);
    await http()
      .delete(`/api/v1/docs/${page.id}`)
      .set(bearer(alice.session))
      .expect(400); // has a sub-page
    await http()
      .delete(`/api/v1/docs/${child.id}`)
      .set(bearer(admin.session))
      .expect(204);
    await http()
      .get(`/api/v1/docs/${child.id}`)
      .set(bearer(alice.session))
      .expect(404);

    await http()
      .post(`/api/v1/projects/${projectId}/archive`)
      .set(bearer(admin.session))
      .expect(200);
    const frozen = await http()
      .get(`/api/v1/docs/${page.id}`)
      .set(bearer(alice.session))
      .expect(200);
    expect(frozen.body.data).toMatchObject({
      canEdit: false,
      canDelete: false,
    });
    await http()
      .patch(`/api/v1/docs/${page.id}`)
      .set(bearer(alice.session))
      .send({ version: 1, body: 'late' })
      .expect(400);
    await create(alice, { title: 'New' }, 400);

    // A member removed from the project loses access.
    await http()
      .post(`/api/v1/projects/${projectId}/unarchive`)
      .set(bearer(admin.session))
      .expect(200);
    await http()
      .delete(`/api/v1/projects/${projectId}/members/${bob.id}`)
      .set(bearer(admin.session))
      .expect(200);
    await http()
      .get(`/api/v1/docs/${page.id}`)
      .set(bearer(bob.session))
      .expect(404);
  });
});
