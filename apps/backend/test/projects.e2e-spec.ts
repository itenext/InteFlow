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

describe('Projects, members, milestones and activity (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let admin: Session;
  let adminId: string;
  let alice: { id: string; session: Session };
  let bob: { id: string; session: Session };
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    const adminUser = await createUser(prisma, { role: 'ADMIN' });
    adminId = adminUser.id;
    admin = await login(app, adminUser.email);
    const a = await createUser(prisma);
    const b = await createUser(prisma);
    alice = { id: a.id, session: await login(app, a.email) };
    bob = { id: b.id, session: await login(app, b.email) };
  });

  afterAll(async () => {
    await app.close();
  });

  const createProject = (body: Record<string, unknown>, session = admin) =>
    http()
      .post('/api/v1/projects')
      .set(bearer(session))
      .send({
        name: 'Website Redesign',
        key: 'web',
        ownerId: alice.id,
        ...body,
      });

  describe('create', () => {
    it('creates a private project with the owner as a member', async () => {
      const res = await createProject({
        startDate: '2026-12-15',
        targetDate: '2027-03-31',
        priority: 'HIGH',
      }).expect(201);
      expect(res.body.data).toMatchObject({
        key: 'WEB',
        name: 'Website Redesign',
        status: 'PLANNED',
        priority: 'HIGH',
        startDate: '2026-12-15',
        targetDate: '2027-03-31',
        owner: { id: alice.id },
        createdBy: { id: adminId },
        memberCount: 1,
        milestones: { total: 0, completed: 0 },
        archivedAt: null,
        canManage: true,
      });
    });

    it('rejects a duplicate key, a bad key and dates in the wrong order', async () => {
      await createProject({}).expect(201);
      const dup = await createProject({ name: 'Other' }).expect(409);
      expect(dup.body.error.message).toMatch(/key already exists/);
      await createProject({ key: '1AB' }).expect(400);
      await createProject({ key: 'A' }).expect(400);
      await createProject({
        key: 'DT',
        startDate: '2027-01-10',
        targetDate: '2027-01-01',
      }).expect(400);
    });

    it('rejects an inactive owner or member and a status of ARCHIVED', async () => {
      const inactive = await createUser(prisma, { isActive: false });
      await createProject({ ownerId: inactive.id }).expect(400);
      await createProject({ memberIds: [inactive.id] }).expect(400);
      await createProject({ status: 'ARCHIVED' }).expect(400);
    });

    it('is Admin only', async () => {
      await createProject({}, alice.session).expect(403);
    });
  });

  describe('visibility', () => {
    it('shows a Team Member only the projects they belong to', async () => {
      const web = (await createProject({})).body.data;
      const ops = (
        await createProject({ key: 'OPS', name: 'Operations', ownerId: bob.id })
      ).body.data;

      const aliceList = await http()
        .get('/api/v1/projects')
        .set(bearer(alice.session))
        .expect(200);
      expect(aliceList.body.data.map((p: { key: string }) => p.key)).toEqual([
        'WEB',
      ]);
      expect(aliceList.body.data[0]).not.toHaveProperty('canManage');

      const detail = await http()
        .get(`/api/v1/projects/${web.id}`)
        .set(bearer(alice.session))
        .expect(200);
      expect(detail.body.data.canManage).toBe(false);

      // Not a member: 404, the project's existence is not revealed.
      for (const path of ['', '/members', '/milestones', '/activity']) {
        await http()
          .get(`/api/v1/projects/${ops.id}${path}`)
          .set(bearer(alice.session))
          .expect(404);
      }

      const adminList = await http()
        .get('/api/v1/projects?sort=name')
        .set(bearer(admin))
        .expect(200);
      expect(adminList.body.data.map((p: { key: string }) => p.key)).toEqual([
        'OPS',
        'WEB',
      ]);
      expect(adminList.body.meta.total).toBe(2);
    });

    it('a Team Member cannot change anything', async () => {
      const web = (await createProject({})).body.data;
      const base = `/api/v1/projects/${web.id}`;
      await http()
        .patch(base)
        .set(bearer(alice.session))
        .send({ name: 'X' })
        .expect(403);
      await http()
        .post(`${base}/archive`)
        .set(bearer(alice.session))
        .expect(403);
      await http()
        .post(`${base}/members`)
        .set(bearer(alice.session))
        .send({ userIds: [bob.id] })
        .expect(403);
      await http()
        .post(`${base}/milestones`)
        .set(bearer(alice.session))
        .send({ title: 'Launch' })
        .expect(403);
    });

    it('filters by search, status and priority', async () => {
      await createProject({ priority: 'LOW' });
      await createProject({ key: 'APP', name: 'Mobile App', status: 'ACTIVE' });
      const search = await http()
        .get('/api/v1/projects?search=mobile')
        .set(bearer(admin))
        .expect(200);
      expect(search.body.data.map((p: { key: string }) => p.key)).toEqual([
        'APP',
      ]);
      const byKey = await http()
        .get('/api/v1/projects?search=we')
        .set(bearer(admin))
        .expect(200);
      expect(byKey.body.data.map((p: { key: string }) => p.key)).toEqual([
        'WEB',
      ]);
      const status = await http()
        .get('/api/v1/projects?status=ACTIVE')
        .set(bearer(admin))
        .expect(200);
      expect(status.body.data).toHaveLength(1);
      const priority = await http()
        .get('/api/v1/projects?priority=LOW')
        .set(bearer(admin))
        .expect(200);
      expect(priority.body.data.map((p: { key: string }) => p.key)).toEqual([
        'WEB',
      ]);
      await http()
        .get('/api/v1/projects?sort=bogus')
        .set(bearer(admin))
        .expect(400);
    });
  });

  describe('edit and archive', () => {
    it('edits fields, keeps the key, and adds a new owner as a member', async () => {
      const web = (await createProject({})).body.data;
      const res = await http()
        .patch(`/api/v1/projects/${web.id}`)
        .set(bearer(admin))
        .send({
          name: 'Website v2',
          status: 'ACTIVE',
          ownerId: bob.id,
          description: '',
        })
        .expect(200);
      expect(res.body.data).toMatchObject({
        name: 'Website v2',
        status: 'ACTIVE',
        key: 'WEB',
        owner: { id: bob.id },
        description: null,
        memberCount: 2,
      });
      // The key is not accepted at all.
      await http()
        .patch(`/api/v1/projects/${web.id}`)
        .set(bearer(admin))
        .send({ key: 'NEW' })
        .expect(400);
      await http()
        .patch(`/api/v1/projects/${web.id}`)
        .set(bearer(admin))
        .send({ name: null })
        .expect(400);
    });

    it('archives (hidden by default, read-only) and restores the previous status', async () => {
      const web = (await createProject({ status: 'ON_HOLD' })).body.data;
      const base = `/api/v1/projects/${web.id}`;
      const archived = await http()
        .post(`${base}/archive`)
        .set(bearer(admin))
        .expect(200);
      expect(archived.body.data.status).toBe('ARCHIVED');
      expect(archived.body.data.archivedAt).not.toBeNull();

      const list = await http()
        .get('/api/v1/projects')
        .set(bearer(admin))
        .expect(200);
      expect(list.body.data).toHaveLength(0);
      const only = await http()
        .get('/api/v1/projects?archived=only')
        .set(bearer(admin))
        .expect(200);
      expect(only.body.data).toHaveLength(1);

      // Members can still read it.
      await http().get(base).set(bearer(alice.session)).expect(200);

      await http()
        .patch(base)
        .set(bearer(admin))
        .send({ name: 'X Y' })
        .expect(400);
      await http()
        .post(`${base}/milestones`)
        .set(bearer(admin))
        .send({ title: 'Launch' })
        .expect(400);

      const restored = await http()
        .post(`${base}/unarchive`)
        .set(bearer(admin))
        .expect(200);
      expect(restored.body.data).toMatchObject({
        status: 'ON_HOLD',
        archivedAt: null,
      });
    });
  });

  describe('members', () => {
    it('adds and removes members, keeping history; the owner stays', async () => {
      const web = (await createProject({})).body.data;
      const base = `/api/v1/projects/${web.id}/members`;

      const added = await http()
        .post(base)
        .set(bearer(admin))
        .send({ userIds: [bob.id, alice.id] })
        .expect(200);
      expect(added.body.data).toHaveLength(2);
      expect(added.body.data[0]).toMatchObject({ id: alice.id, isOwner: true });
      expect(added.body.data[0].email).toBeDefined();

      // Members see teammates without email addresses.
      const asBob = await http().get(base).set(bearer(bob.session)).expect(200);
      expect(asBob.body.data[0]).not.toHaveProperty('email');

      await http().delete(`${base}/${alice.id}`).set(bearer(admin)).expect(400);
      await http().delete(`${base}/${bob.id}`).set(bearer(admin)).expect(200);
      await http().delete(`${base}/${bob.id}`).set(bearer(admin)).expect(404);

      // Bob loses access straight away.
      await http()
        .get(`/api/v1/projects/${web.id}`)
        .set(bearer(bob.session))
        .expect(404);

      // He can be added again; the old row stays as history.
      await http()
        .post(base)
        .set(bearer(admin))
        .send({ userIds: [bob.id] })
        .expect(200);
      const rows = await prisma.projectMember.count({
        where: { projectId: web.id, userId: bob.id },
      });
      expect(rows).toBe(2);
    });

    it('rejects inactive users', async () => {
      const web = (await createProject({})).body.data;
      const inactive = await createUser(prisma, { isActive: false });
      await http()
        .post(`/api/v1/projects/${web.id}/members`)
        .set(bearer(admin))
        .send({ userIds: [inactive.id] })
        .expect(400);
    });
  });

  describe('milestones and activity', () => {
    it('manages milestones and records everything in the activity feed', async () => {
      const web = (await createProject({ memberIds: [bob.id] })).body.data;
      const base = `/api/v1/projects/${web.id}`;

      const later = await http()
        .post(`${base}/milestones`)
        .set(bearer(admin))
        .send({ title: 'Launch', dueDate: '2027-03-01' })
        .expect(201);
      await http()
        .post(`${base}/milestones`)
        .set(bearer(admin))
        .send({ title: 'Design sign-off', dueDate: '2027-01-15' })
        .expect(201);
      await http()
        .post(`${base}/milestones`)
        .set(bearer(admin))
        .send({ title: 'Wishlist' })
        .expect(201);

      const list = await http()
        .get(`${base}/milestones`)
        .set(bearer(alice.session))
        .expect(200);
      expect(list.body.data.map((m: { title: string }) => m.title)).toEqual([
        'Design sign-off',
        'Launch',
        'Wishlist',
      ]);

      const done = await http()
        .patch(`${base}/milestones/${later.body.data.id}`)
        .set(bearer(admin))
        .send({ status: 'COMPLETED' })
        .expect(200);
      expect(done.body.data.completedAt).not.toBeNull();
      const reopened = await http()
        .patch(`${base}/milestones/${later.body.data.id}`)
        .set(bearer(admin))
        .send({ status: 'IN_PROGRESS', dueDate: null })
        .expect(200);
      expect(reopened.body.data).toMatchObject({
        completedAt: null,
        dueDate: null,
      });

      const wishlist = list.body.data[2];
      await http()
        .delete(`${base}/milestones/${wishlist.id}`)
        .set(bearer(admin))
        .expect(204);

      const detail = await http().get(base).set(bearer(admin)).expect(200);
      expect(detail.body.data.milestones).toEqual({ total: 2, completed: 0 });

      await http()
        .patch(base)
        .set(bearer(admin))
        .send({ status: 'ACTIVE' })
        .expect(200);

      const activity = await http()
        .get(`${base}/activity`)
        .set(bearer(bob.session))
        .expect(200);
      const summaries = activity.body.data.map(
        (a: { summary: string }) => a.summary,
      );
      expect(summaries[0]).toBe('changed the status to Active');
      expect(summaries).toContain('deleted the milestone "Wishlist"');
      expect(summaries).toContain('completed the milestone "Launch"');
      expect(summaries).toContain('added the milestone "Design sign-off"');
      expect(summaries).toContain('created the project');
      expect(activity.body.data[0].actor).toEqual({
        id: adminId,
        name: expect.any(String),
        role: 'ADMIN',
      });
      expect(activity.body.meta.total).toBe(summaries.length);
    });

    it('returns 404 for a milestone of another project', async () => {
      const web = (await createProject({})).body.data;
      const ops = (await createProject({ key: 'OPS' })).body.data;
      const m = await http()
        .post(`/api/v1/projects/${web.id}/milestones`)
        .set(bearer(admin))
        .send({ title: 'Launch' })
        .expect(201);
      await http()
        .patch(`/api/v1/projects/${ops.id}/milestones/${m.body.data.id}`)
        .set(bearer(admin))
        .send({ title: 'Moved' })
        .expect(404);
    });
  });
});
