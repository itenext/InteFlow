import type { INestApplication } from '@nestjs/common';
import { todayInTimezone } from '@inteflow/shared';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { addDays } from '../src/tasks/org-clock.service.js';
import { TaskRemindersService } from '../src/tasks/task-reminders.service.js';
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

describe('Reports, reminders, preferences and settings (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let admin: Person;
  let alice: Person;
  let bob: Person;
  let projectId: string;
  const today = todayInTimezone('Asia/Kolkata');
  const http = () => request(app.getHttpServer());

  const person = async (role: 'ADMIN' | 'MEMBER' = 'MEMBER') => {
    const user = await createUser(prisma, { role });
    return { id: user.id, session: await login(app, user.email) };
  };

  const get = (path: string, as: Person) =>
    http().get(`/api/v1${path}`).set(bearer(as.session));

  const createTask = async (body: Record<string, unknown> = {}) =>
    (
      await http()
        .post('/api/v1/tasks')
        .set(bearer(admin.session))
        .send({
          projectId,
          title: 'Build the home page',
          assigneeIds: [alice.id],
          ...body,
        })
        .expect(201)
    ).body.data as { id: string; ref: string };

  const act = (id: string, path: string, as: Person, body: object = {}) =>
    http()
      .post(`/api/v1/tasks/${id}/${path}`)
      .set(bearer(as.session))
      .send(body)
      .expect(200);

  const notifications = async (who: Person) =>
    (await get('/notifications?pageSize=100', who).expect(200)).body.data as {
      id: string;
      type: string;
      title: string;
      entityId: string | null;
      readAt: string | null;
    }[];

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
  });

  afterAll(async () => {
    await app.close();
  });

  describe('reports', () => {
    it('counts a shared task once and lists it for each person', async () => {
      const shared = await createTask({
        assigneeIds: [alice.id, bob.id],
        dueDate: addDays(today, 2),
        priority: 'HIGH',
      });
      await createTask({ title: 'Overdue', dueDate: addDays(today, -1) });
      const done = await createTask({ title: 'Done' });
      await act(done.id, 'start', alice);
      await act(done.id, 'submit-review', alice, { summary: 'Ready' });
      const review = await createTask({ title: 'Waiting' });
      await act(review.id, 'start', alice);
      await act(review.id, 'submit-review', alice, { summary: 'Please check' });
      await act(done.id, 'review', admin, { decision: 'APPROVE' });

      await get('/reports/overview', alice).expect(403);
      const res = await get('/reports/overview', admin).expect(200);
      const o = res.body.data;
      expect(o.today).toBe(today);
      expect(o.projects.PLANNED).toBe(1);
      expect(o.tasks.total).toBe(4);
      expect(o.tasks.byStatus).toMatchObject({
        TODO: 2,
        IN_REVIEW: 1,
        COMPLETED: 1,
      });
      expect(o.tasks.byPriority.HIGH).toBe(1);
      expect(o.tasks.overdue).toBe(1);
      expect(o.upcoming.map((t: { id: string }) => t.id)).toEqual([shared.id]);
      expect(o.awaitingReview.map((t: { id: string }) => t.id)).toEqual([
        review.id,
      ]);
      const aliceRow = o.workload.find(
        (w: { user: { id: string } }) => w.user.id === alice.id,
      );
      const bobRow = o.workload.find(
        (w: { user: { id: string } }) => w.user.id === bob.id,
      );
      expect(aliceRow).toMatchObject({
        open: 3,
        todo: 2,
        inReview: 1,
        overdue: 1,
        dueSoon: 1,
        completed: 1,
      });
      expect(bobRow).toMatchObject({ open: 1, todo: 1, dueSoon: 1 });
      expect(o.trend).toHaveLength(12);
      expect(o.trend.at(-1)).toMatchObject({ created: 4, completed: 1 });
      expect(o.projectProgress[0]).toMatchObject({
        tasks: { total: 4, completed: 1, inReview: 1, open: 3, overdue: 1 },
        completionPct: 25,
        memberCount: 3,
      });
      expect(o.recentActivity.length).toBeGreaterThan(0);
      expect(o.recentActivity[0].project.id).toBe(projectId);
    });

    it('filters task views and exports safe CSV', async () => {
      await createTask({ title: '=HYPERLINK("http://x")' });
      const late = await createTask({
        title: 'Late, "quoted"',
        dueDate: addDays(today, -3),
      });

      const overdue = await get('/reports/tasks?view=overdue', admin).expect(
        200,
      );
      expect(overdue.body.data.map((t: { id: string }) => t.id)).toEqual([
        late.id,
      ]);
      expect(overdue.body.meta.total).toBe(1);
      await get('/reports/tasks', alice).expect(403);

      const csv = await get('/reports/tasks?format=csv', admin).expect(200);
      expect(csv.headers['content-type']).toContain('text/csv');
      expect(csv.headers['content-disposition']).toMatch(
        /attachment; filename="tasks-all-\d{4}-\d{2}-\d{2}\.csv"/,
      );
      const text = csv.text.replace(/^﻿/, '');
      const lines = text.trim().split('\r\n');
      expect(lines[0]).toBe(
        'Ref,Title,Project,Status,Priority,Assignees,Due date,Overdue,Submitted,Completed,Created',
      );
      expect(lines).toHaveLength(3);
      // The formula is neutralised; quotes and commas are escaped.
      expect(text).toContain(`"'=HYPERLINK(""http://x"")"`);
      expect(text).toContain('"Late, ""quoted"""');
      // Errors still come back as JSON.
      const bad = await get('/reports/tasks?view=nope', admin).expect(400);
      expect(bad.body.success).toBe(false);
    });

    it('keeps work-log reports private to each member', async () => {
      const log = (as: Person, minutes: number) =>
        http()
          .post('/api/v1/work-logs')
          .set(bearer(as.session))
          .send({
            workDate: today,
            projectId,
            summary: 'Worked on it',
            minutesSpent: minutes,
          })
          .expect(201);
      await log(alice, 90);
      await log(bob, 30);

      const mine = await get(
        `/reports/work-logs?userId=${bob.id}`,
        alice,
      ).expect(200);
      expect(mine.body.data).toMatchObject({
        totalMinutes: 90,
        entries: 1,
        byPerson: [{ user: { id: alice.id }, minutes: 90, days: 1 }],
        byDay: [{ date: today, minutes: 90 }],
      });
      const all = await get('/reports/work-logs', admin).expect(200);
      expect(all.body.data.totalMinutes).toBe(120);
      const one = await get(`/reports/work-logs?userId=${bob.id}`, admin);
      expect(one.body.data.totalMinutes).toBe(30);

      const csv = await get('/reports/work-logs?format=csv', alice).expect(200);
      expect(csv.text.trim().split('\r\n')).toHaveLength(2);
      await get(
        `/reports/work-logs?from=${today}&to=${addDays(today, -1)}`,
        admin,
      ).expect(400);
      await get(
        '/reports/workload?from=2020-01-01&to=2026-12-31',
        admin,
      ).expect(400);
    });

    it('builds a person’s own activity and task history', async () => {
      const task = await createTask({ title: 'Footer' });
      await act(task.id, 'start', alice);
      await http()
        .post(`/api/v1/tasks/${task.id}/updates`)
        .set(bearer(alice.session))
        .send({ summary: 'Half way', progressPct: 50 })
        .expect(201);
      await act(task.id, 'submit-review', alice, { summary: 'Ready' });
      await act(task.id, 'review', admin, {
        decision: 'REQUEST_CHANGES',
        feedback: 'Fix the colours',
      });
      await createTask({ title: 'Bob only', assigneeIds: [bob.id] });

      const res = await get(
        `/reports/my-activity?userId=${bob.id}`,
        alice,
      ).expect(200);
      const kinds = res.body.data.map((i: { kind: string }) => i.kind);
      expect(kinds).toEqual([
        'CHANGES_REQUESTED',
        'SUBMITTED',
        'UPDATE',
        'ASSIGNED',
      ]);
      expect(res.body.data[0]).toMatchObject({
        text: 'Fix the colours',
        actor: { id: admin.id },
        task: { id: task.id, ref: 'WEB-1' },
      });
      // The Admin can look at a member's history.
      const bobs = await get(`/reports/my-activity?userId=${bob.id}`, admin);
      expect(bobs.body.data.map((i: { kind: string }) => i.kind)).toEqual([
        'ASSIGNED',
      ]);

      const pending = await get('/reports/my-tasks', alice).expect(200);
      expect(pending.body.data.map((t: { id: string }) => t.id)).toEqual([
        task.id,
      ]);
      const completed = await get('/reports/my-tasks?view=completed', alice);
      expect(completed.body.data).toEqual([]);
      const csv = await get('/reports/my-activity?format=csv', alice).expect(
        200,
      );
      expect(csv.text).toContain('Changes requested');
    });
  });

  describe('notifications', () => {
    it('sends deadline reminders once', async () => {
      const soon = await createTask({
        title: 'Soon',
        dueDate: addDays(today, 1),
      });
      const late = await createTask({
        title: 'Late',
        dueDate: addDays(today, -2),
      });
      await createTask({ title: 'Later', dueDate: addDays(today, 5) });
      const reminders = app.get(TaskRemindersService);
      expect(await reminders.run()).toBe(2);
      expect(await reminders.run()).toBe(0);

      const forAlice = await notifications(alice);
      const dueSoon = forAlice.filter((n) => n.type === 'TASK_DUE_SOON');
      expect(dueSoon).toHaveLength(1);
      expect(dueSoon[0]).toMatchObject({ entityId: soon.id });
      expect(dueSoon[0]!.title).toContain('is due tomorrow');
      const overdue = forAlice.filter((n) => n.type === 'TASK_OVERDUE');
      expect(overdue.map((n) => n.entityId)).toEqual([late.id]);
      // The Admin hears about overdue work too.
      expect(
        (await notifications(admin)).filter((n) => n.type === 'TASK_OVERDUE'),
      ).toHaveLength(1);
    });

    it('lets people turn notification types off', async () => {
      const prefs = await get('/notifications/preferences', alice).expect(200);
      expect(prefs.body.data).toEqual({ muted: [] });
      await http()
        .put('/api/v1/notifications/preferences')
        .set(bearer(alice.session))
        .send({ muted: ['NOT_A_TYPE'] })
        .expect(400);
      const saved = await http()
        .put('/api/v1/notifications/preferences')
        .set(bearer(alice.session))
        // Review notifications are the Admin's; a member cannot mute them.
        .send({ muted: ['TASK_ASSIGNED', 'TASK_SUBMITTED'] })
        .expect(200);
      expect(saved.body.data).toEqual({ muted: ['TASK_ASSIGNED'] });

      await createTask({ assigneeIds: [alice.id, bob.id] });
      expect(
        (await notifications(alice)).filter((n) => n.type === 'TASK_ASSIGNED'),
      ).toHaveLength(0);
      expect(
        (await notifications(bob)).filter((n) => n.type === 'TASK_ASSIGNED'),
      ).toHaveLength(1);
    });

    it('tells the Admin about progress updates', async () => {
      const task = await createTask();
      await act(task.id, 'start', alice);
      await http()
        .post(`/api/v1/tasks/${task.id}/updates`)
        .set(bearer(alice.session))
        .send({ summary: 'Half way', progressPct: 50, blocker: 'Need logo' })
        .expect(201);
      const [latest] = await notifications(admin);
      expect(latest).toMatchObject({
        type: 'TASK_UPDATE_POSTED',
        entityId: task.id,
      });
      expect(latest!.title).toContain('(50%) with a blocker');
    });

    it('keeps one unread message notification per conversation', async () => {
      const opened = await http()
        .post('/api/v1/conversations/direct')
        .set(bearer(alice.session))
        .send({ userId: bob.id })
        .expect(200);
      const id = opened.body.data.id as string;
      const send = (as: Person, body: string) =>
        http()
          .post(`/api/v1/conversations/${id}/messages`)
          .set(bearer(as.session))
          .send({ body })
          .expect(201);
      await send(alice, 'Hello');
      await send(alice, 'Are you there?');
      let forBob = (await notifications(bob)).filter(
        (n) => n.type === 'MESSAGE_RECEIVED',
      );
      expect(forBob).toHaveLength(1);
      expect(forBob[0]).toMatchObject({ entityId: id, readAt: null });

      await http()
        .post(`/api/v1/conversations/${id}/read`)
        .set(bearer(bob.session))
        .expect(204);
      forBob = (await notifications(bob)).filter(
        (n) => n.type === 'MESSAGE_RECEIVED',
      );
      expect(forBob[0]!.readAt).not.toBeNull();

      // After reading, the next message starts a new notification.
      await send(alice, 'One more thing');
      forBob = (await notifications(bob)).filter(
        (n) => n.type === 'MESSAGE_RECEIVED',
      );
      expect(forBob).toHaveLength(2);
      // The sender never gets one.
      expect(
        (await notifications(alice)).filter(
          (n) => n.type === 'MESSAGE_RECEIVED',
        ),
      ).toHaveLength(0);
    });
  });

  describe('settings and audit history', () => {
    it('lets only the Admin change settings, and records it', async () => {
      const read = await get('/settings', alice).expect(200);
      expect(read.body.data).toMatchObject({
        organizationName: 'Intenext Solutions',
        defaultTimezone: 'Asia/Kolkata',
        maxActiveUsers: 10,
        activeUsers: 3,
      });
      await http()
        .patch('/api/v1/settings')
        .set(bearer(alice.session))
        .send({ organizationName: 'Nope' })
        .expect(403);
      await http()
        .patch('/api/v1/settings')
        .set(bearer(admin.session))
        .send({ defaultTimezone: 'Mars/Olympus' })
        .expect(400);
      await http()
        .patch('/api/v1/settings')
        .set(bearer(admin.session))
        .send({ maxActiveUsers: 50 })
        .expect(400);
      const saved = await http()
        .patch('/api/v1/settings')
        .set(bearer(admin.session))
        .send({ organizationName: 'Intenext', defaultTimezone: 'UTC' })
        .expect(200);
      expect(saved.body.data).toMatchObject({
        organizationName: 'Intenext',
        defaultTimezone: 'UTC',
        maxActiveUsers: 10,
      });

      await get('/audit-logs', alice).expect(403);
      const logs = await get('/audit-logs?category=settings', admin).expect(
        200,
      );
      expect(logs.body.data).toHaveLength(1);
      expect(logs.body.data[0]).toMatchObject({
        action: 'settings.updated',
        category: 'settings',
        actor: { id: admin.id },
        summary:
          'renamed the organisation to "Intenext" and set the timezone to UTC',
      });
      const signIns = await get('/audit-logs?category=auth', admin);
      expect(signIns.body.data.length).toBeGreaterThanOrEqual(3);
      expect(signIns.body.data[0].summary).toBe('signed in');
      expect(JSON.stringify(signIns.body.data)).not.toMatch(
        /password|token|hash/i,
      );

      const csv = await get('/audit-logs?format=csv', admin).expect(200);
      expect(csv.text).toContain('When,Who,Action,Summary,Project,IP address');
      expect(csv.text).toContain('settings.updated');
    });
  });
});
