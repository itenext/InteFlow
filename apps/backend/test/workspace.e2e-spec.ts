import type { INestApplication } from '@nestjs/common';
import { todayInTimezone } from '@inteflow/shared';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { addDays } from '../src/tasks/org-clock.service.js';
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
  session: Session;
}

describe('Work logs and dashboard (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let admin: Person;
  let alice: Person;
  let bob: Person;
  let projectId: string;
  let otherProjectId: string;
  const today = todayInTimezone('Asia/Kolkata');
  const http = () => request(app.getHttpServer());

  const person = async (role: 'ADMIN' | 'MEMBER' = 'MEMBER') => {
    const user = await createUser(prisma, { role });
    return { id: user.id, session: await login(app, user.email) };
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
    const o = await http()
      .post('/api/v1/projects')
      .set(bearer(admin.session))
      .send({ name: 'Ops', key: 'OPS', ownerId: admin.id })
      .expect(201);
    otherProjectId = o.body.data.id;
  });

  afterAll(async () => {
    await app.close();
  });

  const log = (as: Person, body: Record<string, unknown> = {}) =>
    http()
      .post('/api/v1/work-logs')
      .set(bearer(as.session))
      .send({
        workDate: today,
        projectId,
        summary: 'Built the header',
        minutesSpent: 120,
        ...body,
      });

  it('logs your own work and never changes the task', async () => {
    const task = await http()
      .post('/api/v1/tasks')
      .set(bearer(admin.session))
      .send({ projectId, title: 'Header', assigneeIds: [alice.id] })
      .expect(201);
    const res = await log(alice, {
      taskId: task.body.data.id,
      blockers: 'Waiting for logo',
      // A user id in the body is rejected, never trusted.
    }).expect(201);
    expect(res.body.data).toMatchObject({
      user: { id: alice.id },
      workDate: today,
      task: { ref: 'WEB-1' },
      minutesSpent: 120,
      canEdit: true,
    });
    await log(alice, { userId: bob.id }).expect(400);
    const after = await http()
      .get(`/api/v1/tasks/${task.body.data.id}`)
      .set(bearer(admin.session));
    expect(after.body.data).toMatchObject({
      status: 'TODO',
      assignees: [{ progressPct: null }],
    });
  });

  it('enforces the date window, project membership and the 24-hour day', async () => {
    await log(alice, { workDate: addDays(today, 1) }).expect(400);
    await log(alice, { workDate: addDays(today, -8) }).expect(400);
    await log(alice, { workDate: addDays(today, -7) }).expect(201);
    await log(alice, { projectId: otherProjectId }).expect(400);
    await log(alice, { minutesSpent: 0 }).expect(400);
    await log(alice, { minutesSpent: 1000 }).expect(201);
    await log(alice, { minutesSpent: 500 }).expect(400);
    await log(alice, { minutesSpent: 440 }).expect(201);
  });

  it('shows members only their own logs; the Admin sees and totals all', async () => {
    await log(alice).expect(201);
    await log(bob, { minutesSpent: 30, blockers: 'VPN down' }).expect(201);
    await log(bob, { minutesSpent: 45, workDate: addDays(today, -1) }).expect(
      201,
    );

    const mine = await http()
      .get('/api/v1/work-logs')
      .set(bearer(alice.session))
      .expect(200);
    expect(mine.body.data).toHaveLength(1);
    const sneaky = await http()
      .get(`/api/v1/work-logs?userId=${bob.id}`)
      .set(bearer(alice.session))
      .expect(200);
    expect(
      sneaky.body.data.every(
        (l: { user: { id: string } }) => l.user.id === alice.id,
      ),
    ).toBe(true);

    const all = await http()
      .get('/api/v1/work-logs')
      .set(bearer(admin.session))
      .expect(200);
    expect(all.body.meta.total).toBe(3);
    expect(all.body.data[0].canEdit).toBe(false);

    await http()
      .get(`/api/v1/work-logs/totals?from=${addDays(today, -6)}&to=${today}`)
      .set(bearer(alice.session))
      .expect(403);
    const totals = await http()
      .get(`/api/v1/work-logs/totals?from=${addDays(today, -6)}&to=${today}`)
      .set(bearer(admin.session))
      .expect(200);
    const byId = Object.fromEntries(
      totals.body.data.map((t: { user: { id: string } }) => [t.user.id, t]),
    );
    expect(byId[alice.id]).toMatchObject({
      minutes: 120,
      entries: 1,
      days: 1,
      blockers: 0,
    });
    expect(byId[bob.id]).toMatchObject({
      minutes: 75,
      entries: 2,
      days: 2,
      blockers: 1,
    });
  });

  it('only the author edits or deletes a log', async () => {
    const id = (await log(alice)).body.data.id;
    await http()
      .patch(`/api/v1/work-logs/${id}`)
      .set(bearer(bob.session))
      .send({ minutesSpent: 5 })
      .expect(404);
    await http()
      .patch(`/api/v1/work-logs/${id}`)
      .set(bearer(admin.session))
      .send({ minutesSpent: 5 })
      .expect(403);
    const edited = await http()
      .patch(`/api/v1/work-logs/${id}`)
      .set(bearer(alice.session))
      .send({ minutesSpent: 90, nextSteps: 'Footer' })
      .expect(200);
    expect(edited.body.data).toMatchObject({
      minutesSpent: 90,
      nextSteps: 'Footer',
    });
    await http()
      .delete(`/api/v1/work-logs/${id}`)
      .set(bearer(bob.session))
      .expect(404);
    await http()
      .delete(`/api/v1/work-logs/${id}`)
      .set(bearer(alice.session))
      .expect(204);

    // Older than the window: read-only.
    const old = await prisma.workLog.create({
      data: {
        userId: alice.id,
        projectId,
        workDate: new Date(`${addDays(today, -10)}T00:00:00Z`),
        summary: 'Old work',
        minutesSpent: 60,
      },
    });
    await http()
      .patch(`/api/v1/work-logs/${old.id}`)
      .set(bearer(alice.session))
      .send({ minutesSpent: 5 })
      .expect(400);
  });

  it('counts dashboard numbers per role, each task once', async () => {
    const make = (body: Record<string, unknown>) =>
      http()
        .post('/api/v1/tasks')
        .set(bearer(admin.session))
        .send({ projectId, title: 'Task', ...body })
        .expect(201);
    await make({
      assigneeIds: [alice.id, bob.id],
      dueDate: addDays(today, -1),
    });
    const t2 = (await make({ assigneeIds: [alice.id], dueDate: today })).body
      .data.id;
    await make({ assigneeIds: [bob.id] });
    await http()
      .post(`/api/v1/tasks/${t2}/start`)
      .set(bearer(alice.session))
      .expect(200);
    await http()
      .post(`/api/v1/tasks/${t2}/submit-review`)
      .set(bearer(alice.session))
      .send({ summary: 'Done' })
      .expect(200);
    await log(alice, { minutesSpent: 50 }).expect(201);
    await log(bob, { minutesSpent: 10 }).expect(201);

    const forAdmin = await http()
      .get('/api/v1/dashboard')
      .set(bearer(admin.session))
      .expect(200);
    expect(forAdmin.body.data).toMatchObject({
      role: 'ADMIN',
      today,
      tasks: { open: 3, inReview: 1, overdue: 1 },
      activeProjects: 2,
      minutesLoggedToday: 60,
    });
    const forAlice = await http()
      .get('/api/v1/dashboard')
      .set(bearer(alice.session))
      .expect(200);
    expect(forAlice.body.data).toMatchObject({
      role: 'MEMBER',
      tasks: { open: 2, inReview: 1, overdue: 1, dueThisWeek: 1 },
      activeProjects: 1,
      minutesLoggedToday: 50,
    });
  });
});
