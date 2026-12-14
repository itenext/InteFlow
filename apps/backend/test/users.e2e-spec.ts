import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { PrismaService } from '../src/database/prisma.service.js';
import {
  bearer,
  CLIENT,
  createTestApp,
  createUser,
  login,
  resetDatabase,
  type Session,
} from './helpers.js';

describe('Users and permissions (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let admin: Session;
  let adminId: string;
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
  });

  afterAll(async () => {
    await app.close();
  });

  const createMember = (email: string, session = admin) =>
    http()
      .post('/api/v1/users')
      .set(bearer(session))
      .send({ name: 'New Member', email });

  describe('Admin creates Team Members', () => {
    it('creates a member with a one-time temporary password', async () => {
      const res = await createMember('Priya@Intenext.test').expect(201);
      expect(res.body.data.user).toMatchObject({
        email: 'priya@intenext.test',
        role: 'MEMBER',
        isActive: true,
        mustChangePassword: true,
      });
      expect(res.body.data.temporaryPassword).toMatch(/^\S{4}-\S{4}-\S{4}$/);

      // The member can sign in with it, and must then change it.
      const session = await login(
        app,
        'priya@intenext.test',
        res.body.data.temporaryPassword,
      );
      const me = await http().get('/api/v1/auth/me').set(bearer(session));
      expect(me.body.data.mustChangePassword).toBe(true);

      const audit = await prisma.activityLog.findFirstOrThrow({
        where: { action: 'user.created' },
      });
      expect(audit.actorId).toBe(adminId);
      expect(JSON.stringify(audit.after)).not.toMatch(/password/i);
    });

    it('rejects a duplicate email', async () => {
      await createMember('dup@intenext.test').expect(201);
      const res = await createMember('DUP@intenext.test').expect(409);
      expect(res.body.error.message).toMatch(/already exists/);
    });

    it('cannot be used to create an Admin or set a role', async () => {
      const res = await http()
        .post('/api/v1/users')
        .set(bearer(admin))
        .send({ name: 'Sneaky', email: 'sneaky@intenext.test', role: 'ADMIN' })
        .expect(400);
      expect(res.body.error.details).toContain(
        'property role should not exist',
      );
    });
  });

  describe('active account limit (10)', () => {
    it('allows 1 Admin + 9 members and refuses the 11th active account', async () => {
      for (let i = 1; i <= 9; i += 1) {
        await createMember(`member${i}@intenext.test`).expect(201);
      }
      const res = await createMember('member10@intenext.test').expect(409);
      expect(res.body.error.message).toMatch(/limit of 10 active accounts/);
      expect(await prisma.user.count({ where: { isActive: true } })).toBe(10);
    });

    it('holds under simultaneous requests', async () => {
      for (let i = 1; i <= 8; i += 1) {
        await createUser(prisma);
      }
      const results = await Promise.all(
        [1, 2, 3, 4].map((i) => createMember(`race${i}@intenext.test`)),
      );
      expect(results.filter((r) => r.status === 201)).toHaveLength(1);
      expect(results.filter((r) => r.status === 409)).toHaveLength(3);
      expect(await prisma.user.count({ where: { isActive: true } })).toBe(10);
    });

    it('frees a place on deactivation and checks the limit on reactivation', async () => {
      const members = [];
      for (let i = 1; i <= 9; i += 1) {
        members.push(await createUser(prisma));
      }
      await http()
        .post(`/api/v1/users/${members[0]!.id}/deactivate`)
        .set(bearer(admin))
        .expect(200);
      await createMember('replacement@intenext.test').expect(201);

      const res = await http()
        .post(`/api/v1/users/${members[0]!.id}/reactivate`)
        .set(bearer(admin))
        .expect(409);
      expect(res.body.error.message).toMatch(/limit/);
    });
  });

  describe('single Admin', () => {
    it('the database refuses a second active Admin', async () => {
      await expect(createUser(prisma, { role: 'ADMIN' })).rejects.toThrow();
    });

    it('the Admin cannot be deactivated', async () => {
      await http()
        .post(`/api/v1/users/${adminId}/deactivate`)
        .set(bearer(admin))
        .expect(400);
    });
  });

  describe('deactivation and reactivation', () => {
    it('deactivation ends the member sessions and keeps the record', async () => {
      const member = await createUser(prisma);
      const session = await login(app, member.email);

      const res = await http()
        .post(`/api/v1/users/${member.id}/deactivate`)
        .set(bearer(admin))
        .expect(200);
      expect(res.body.data.isActive).toBe(false);
      expect(res.body.data.deactivatedAt).not.toBeNull();

      await http().get('/api/v1/auth/me').set(bearer(session)).expect(401);
      await http()
        .post('/api/v1/auth/refresh')
        .set(CLIENT)
        .set('Cookie', session.cookie)
        .expect(401);

      await http()
        .post(`/api/v1/users/${member.id}/reactivate`)
        .set(bearer(admin))
        .expect(200);
      await login(app, member.email);
    });
  });

  describe('credential reset', () => {
    it('issues a new temporary password and signs the member out', async () => {
      const member = await createUser(prisma);
      const session = await login(app, member.email);
      const res = await http()
        .post(`/api/v1/users/${member.id}/reset-credentials`)
        .set(bearer(admin))
        .expect(200);
      expect(res.body.data.user.mustChangePassword).toBe(true);

      await http()
        .post('/api/v1/auth/refresh')
        .set(CLIENT)
        .set('Cookie', session.cookie)
        .expect(401);
      await login(app, member.email, res.body.data.temporaryPassword);
    });
  });

  describe('Team Member permissions', () => {
    let member: Session;
    let memberId: string;

    beforeEach(async () => {
      const user = await createUser(prisma);
      memberId = user.id;
      member = await login(app, user.email);
    });

    it('cannot list, create, edit, deactivate or reset accounts', async () => {
      const other = await createUser(prisma);
      await http().get('/api/v1/users').set(bearer(member)).expect(403);
      await createMember('x@intenext.test', member).expect(403);
      await http()
        .patch(`/api/v1/users/${other.id}`)
        .set(bearer(member))
        .send({ name: 'Changed' })
        .expect(403);
      await http()
        .post(`/api/v1/users/${other.id}/deactivate`)
        .set(bearer(member))
        .expect(403);
      await http()
        .post(`/api/v1/users/${other.id}/reset-credentials`)
        .set(bearer(member))
        .expect(403);
    });

    it("cannot read another member's account, but can read their own", async () => {
      const other = await createUser(prisma);
      await http()
        .get(`/api/v1/users/${other.id}`)
        .set(bearer(member))
        .expect(404);
      await http()
        .get(`/api/v1/users/${memberId}`)
        .set(bearer(member))
        .expect(200);
    });

    it('sees only names and roles in the directory', async () => {
      const res = await http()
        .get('/api/v1/users/directory')
        .set(bearer(member))
        .expect(200);
      expect(Object.keys(res.body.data[0]).sort()).toEqual([
        'id',
        'name',
        'role',
      ]);
    });

    it('can update their own name and timezone but not email or role', async () => {
      const res = await http()
        .patch('/api/v1/users/me')
        .set(bearer(member))
        .send({ name: 'Renamed Member', timezone: 'Asia/Kolkata' })
        .expect(200);
      expect(res.body.data).toMatchObject({
        name: 'Renamed Member',
        timezone: 'Asia/Kolkata',
        role: 'MEMBER',
      });
      await http()
        .patch('/api/v1/users/me')
        .set(bearer(member))
        .send({ role: 'ADMIN' })
        .expect(400);
      await http()
        .patch('/api/v1/users/me')
        .set(bearer(member))
        .send({ email: 'new@intenext.test' })
        .expect(400);
    });
  });

  describe('Admin list and edit', () => {
    it('lists with pagination, search and status filter', async () => {
      await createUser(prisma, { email: 'findme@intenext.test' });
      await createUser(prisma, { isActive: false });
      const all = await http()
        .get('/api/v1/users?pageSize=2')
        .set(bearer(admin))
        .expect(200);
      expect(all.body.meta).toMatchObject({ page: 1, pageSize: 2, total: 3 });

      const found = await http()
        .get('/api/v1/users?search=findme')
        .set(bearer(admin))
        .expect(200);
      expect(found.body.data).toHaveLength(1);

      const inactive = await http()
        .get('/api/v1/users?status=inactive')
        .set(bearer(admin))
        .expect(200);
      expect(inactive.body.data).toHaveLength(1);
    });

    it('edits a member and records before/after in the audit log', async () => {
      const member = await createUser(prisma);
      await http()
        .patch(`/api/v1/users/${member.id}`)
        .set(bearer(admin))
        .send({ name: 'Edited Name' })
        .expect(200);
      const audit = await prisma.activityLog.findFirstOrThrow({
        where: { action: 'user.updated', entityId: member.id },
      });
      expect(audit.before).toMatchObject({ name: member.name });
      expect(audit.after).toMatchObject({ name: 'Edited Name' });
    });

    it('reports account usage', async () => {
      await createUser(prisma);
      const res = await http()
        .get('/api/v1/users/usage')
        .set(bearer(admin))
        .expect(200);
      expect(res.body.data).toEqual({ activeUsers: 2, maxActiveUsers: 10 });
    });
  });

  describe('audit trail', () => {
    it('cannot be changed or deleted', async () => {
      await createMember('audited@intenext.test').expect(201);
      await expect(
        prisma.activityLog.updateMany({ data: { action: 'tampered' } }),
      ).rejects.toThrow(/append-only/);
      await expect(prisma.activityLog.deleteMany()).rejects.toThrow(
        /append-only/,
      );
    });
  });
});
