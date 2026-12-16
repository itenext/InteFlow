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
  session: Session;
}

describe('Tasks and the approval workflow (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let admin: Person;
  let alice: Person; // assignee
  let bob: Person; // project member, not assigned
  let carol: Person; // not in the project
  let projectId: string;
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
    carol = await person();
    const project = await http()
      .post('/api/v1/projects')
      .set(bearer(admin.session))
      .send({
        name: 'Website',
        key: 'WEB',
        ownerId: admin.id,
        memberIds: [alice.id, bob.id],
      })
      .expect(201);
    projectId = project.body.data.id;
  });

  afterAll(async () => {
    await app.close();
  });

  const createTask = (body: Record<string, unknown> = {}, as = admin) =>
    http()
      .post('/api/v1/tasks')
      .set(bearer(as.session))
      .send({
        projectId,
        title: 'Build the home page',
        assigneeIds: [alice.id],
        ...body,
      });

  const act = (id: string, path: string, as: Person, body: object = {}) =>
    http()
      .post(`/api/v1/tasks/${id}/${path}`)
      .set(bearer(as.session))
      .send(body);

  describe('create', () => {
    it('numbers tasks per project and adds assignees', async () => {
      const first = await createTask({
        dueDate: '2027-01-10',
        estimateHours: 6.5,
      }).expect(201);
      expect(first.body.data).toMatchObject({
        ref: 'WEB-1',
        status: 'TODO',
        estimateHours: 6.5,
        dueDate: '2027-01-10',
        assignees: [{ id: alice.id, progressPct: null }],
        allowedActions: ['hold', 'edit', 'assign', 'checklist', 'comment'],
      });
      const second = await createTask({
        title: 'Footer',
        assigneeIds: [],
      }).expect(201);
      expect(second.body.data.ref).toBe('WEB-2');
    });

    it('only assigns active Team Members of the project', async () => {
      await createTask({ assigneeIds: [carol.id] }).expect(400);
      await createTask({ assigneeIds: [admin.id] }).expect(400);
    });

    it('rejects bad dates, a milestone of another project and a status field', async () => {
      await createTask({
        startDate: '2027-01-10',
        dueDate: '2027-01-01',
      }).expect(400);
      const other = await http()
        .post('/api/v1/projects')
        .set(bearer(admin.session))
        .send({ name: 'Ops', key: 'OPS', ownerId: admin.id })
        .expect(201);
      const m = await http()
        .post(`/api/v1/projects/${other.body.data.id}/milestones`)
        .set(bearer(admin.session))
        .send({ title: 'Elsewhere' })
        .expect(201);
      await createTask({ milestoneId: m.body.data.id }).expect(400);
      await createTask({ status: 'COMPLETED' }).expect(400);
    });

    it('is Admin only', async () => {
      await createTask({}, alice).expect(403);
    });
  });

  describe('visibility', () => {
    it('shows tasks to project members only', async () => {
      const task = (await createTask()).body.data;
      for (const path of [
        '',
        '/updates',
        '/comments',
        '/reviews',
        '/assignment-history',
      ]) {
        await http()
          .get(`/api/v1/tasks/${task.id}${path}`)
          .set(bearer(carol.session))
          .expect(404);
      }
      const asBob = await http()
        .get(`/api/v1/tasks/${task.id}`)
        .set(bearer(bob.session))
        .expect(200);
      expect(asBob.body.data.allowedActions).toEqual(['comment']);
      const carolList = await http()
        .get('/api/v1/tasks')
        .set(bearer(carol.session))
        .expect(200);
      expect(carolList.body.data).toHaveLength(0);
      const mine = await http()
        .get('/api/v1/tasks?assigneeId=me')
        .set(bearer(alice.session))
        .expect(200);
      expect(mine.body.data.map((t: { ref: string }) => t.ref)).toEqual([
        'WEB-1',
      ]);
      const byRef = await http()
        .get('/api/v1/tasks?search=web-1')
        .set(bearer(admin.session))
        .expect(200);
      expect(byRef.body.data).toHaveLength(1);
    });
  });

  describe('workflow', () => {
    it('runs the full approval cycle; only an Admin review completes', async () => {
      const id = (await createTask()).body.data.id;

      // Bob is in the project but not assigned.
      await act(id, 'start', bob).expect(400);
      await act(id, 'start', admin).expect(400);
      const started = await act(id, 'start', alice).expect(200);
      expect(started.body.data.status).toBe('IN_PROGRESS');

      await http()
        .post(`/api/v1/tasks/${id}/updates`)
        .set(bearer(alice.session))
        .send({ summary: 'Header done', progressPct: 60 })
        .expect(201);
      const afterUpdate = await http()
        .get(`/api/v1/tasks/${id}`)
        .set(bearer(admin.session));
      expect(afterUpdate.body.data).not.toHaveProperty('progressPct');
      expect(afterUpdate.body.data.assignees[0].progressPct).toBe(60);

      await act(id, 'submit-review', alice, {}).expect(400); // summary required
      await act(id, 'submit-review', alice, { summary: 'Ready' }).expect(200);

      // A member can never approve, even their own task.
      await act(id, 'review', alice, { decision: 'APPROVE' }).expect(403);
      // Changes need feedback.
      await act(id, 'review', admin, { decision: 'REQUEST_CHANGES' }).expect(
        400,
      );
      const changes = await act(id, 'review', admin, {
        decision: 'REQUEST_CHANGES',
        feedback: 'Fix the logo size',
      }).expect(200);
      expect(changes.body.data.status).toBe('REVISION_REQUIRED');

      await act(id, 'submit-review', alice, { summary: 'Logo fixed' }).expect(
        200,
      );
      const approved = await act(id, 'review', admin, {
        decision: 'APPROVE',
        feedback: 'Looks great',
      }).expect(200);
      expect(approved.body.data).toMatchObject({
        status: 'COMPLETED',
        assignees: [{ id: alice.id, progressPct: 100 }],
        allowedActions: ['reopen', 'comment'],
      });
      expect(approved.body.data.completedAt).not.toBeNull();

      // Completed tasks are locked for edits and updates.
      await http()
        .patch(`/api/v1/tasks/${id}`)
        .set(bearer(admin.session))
        .send({ title: 'New' })
        .expect(400);
      await http()
        .post(`/api/v1/tasks/${id}/updates`)
        .set(bearer(alice.session))
        .send({ summary: 'More', progressPct: 100 })
        .expect(400);

      await act(id, 'reopen', alice, { reason: 'Please' }).expect(403);
      await act(id, 'reopen', admin, {}).expect(400);
      const reopened = await act(id, 'reopen', admin, {
        reason: 'Client changed copy',
      }).expect(200);
      expect(reopened.body.data).toMatchObject({
        status: 'REVISION_REQUIRED',
        completedAt: null,
      });

      const history = await http()
        .get(`/api/v1/tasks/${id}/reviews`)
        .set(bearer(bob.session))
        .expect(200);
      expect(history.body.data.map((r: { type: string }) => r.type)).toEqual([
        'SUBMISSION',
        'REQUEST_CHANGES',
        'SUBMISSION',
        'APPROVE',
        'REOPEN',
      ]);
      expect(history.body.data[1].note).toBe('Fix the logo size');

      const activity = await http()
        .get(`/api/v1/projects/${projectId}/activity?pageSize=50`)
        .set(bearer(alice.session))
        .expect(200);
      const summaries = activity.body.data.map(
        (a: { summary: string }) => a.summary,
      );
      expect(summaries).toContain('approved WEB-1 "Build the home page"');
      expect(summaries).toContain(
        'submitted WEB-1 "Build the home page" for review',
      );
    });

    it('never lets status change through PATCH', async () => {
      const id = (await createTask()).body.data.id;
      await http()
        .patch(`/api/v1/tasks/${id}`)
        .set(bearer(admin.session))
        .send({ status: 'COMPLETED' })
        .expect(400);
    });

    it('the database refuses COMPLETED without an approving review', async () => {
      const id = (await createTask()).body.data.id;
      await expect(
        prisma.task.update({
          where: { id },
          data: { status: 'COMPLETED', completedAt: new Date() },
        }),
      ).rejects.toThrow();
      // A review of another type cannot be used either.
      const review = await prisma.taskReview.create({
        data: { taskId: id, type: 'SUBMISSION', actorId: alice.id },
      });
      await expect(
        prisma.task.update({
          where: { id },
          data: {
            status: 'COMPLETED',
            completedAt: new Date(),
            completedByReviewId: review.id,
          },
        }),
      ).rejects.toThrow();
      await expect(
        prisma.taskReview.update({
          where: { id: review.id },
          data: { note: 'x' },
        }),
      ).rejects.toThrow();
    });

    it('two simultaneous approvals: exactly one succeeds', async () => {
      const id = (await createTask()).body.data.id;
      await act(id, 'start', alice).expect(200);
      await act(id, 'submit-review', alice, { summary: 'Done' }).expect(200);
      const results = await Promise.all([
        act(id, 'review', admin, { decision: 'APPROVE' }),
        act(id, 'review', admin, {
          decision: 'REQUEST_CHANGES',
          feedback: 'Wait',
        }),
      ]);
      expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([
        200, 400,
      ]);
      const reviews = await prisma.taskReview.count({
        where: { taskId: id, type: { in: ['APPROVE', 'REQUEST_CHANGES'] } },
      });
      expect(reviews).toBe(1);
    });

    it('hold returns the task to its previous status', async () => {
      const id = (await createTask()).body.data.id;
      await act(id, 'start', alice).expect(200);
      await act(id, 'hold', alice).expect(403);
      const held = await act(id, 'hold', admin, {
        reason: 'Waiting for client',
      }).expect(200);
      expect(held.body.data.status).toBe('ON_HOLD');
      await http()
        .post(`/api/v1/tasks/${id}/updates`)
        .set(bearer(alice.session))
        .send({ summary: 'x y z', progressPct: 10 })
        .expect(400);
      const resumed = await act(id, 'resume', admin).expect(200);
      expect(resumed.body.data.status).toBe('IN_PROGRESS');
    });
  });

  describe('assignees and progress', () => {
    it('keeps assignment history and per-person progress', async () => {
      const id = (await createTask()).body.data.id;
      await act(id, 'start', alice).expect(200);
      await http()
        .post(`/api/v1/tasks/${id}/updates`)
        .set(bearer(alice.session))
        .send({ summary: 'Half way', progressPct: 80, blocker: 'Need images' })
        .expect(201);
      const both = await http()
        .put(`/api/v1/tasks/${id}/assignees`)
        .set(bearer(admin.session))
        .send({ userIds: [alice.id, bob.id] })
        .expect(200);
      // No averaging: Alice keeps her 80, Bob has not reported yet.
      expect(both.body.data.assignees).toMatchObject([
        { id: alice.id, progressPct: 80 },
        { id: bob.id, progressPct: null },
      ]);
      expect(both.body.data.allowedActions).not.toContain('start');

      // Bob is now assigned and can post his own progress.
      await http()
        .post(`/api/v1/tasks/${id}/updates`)
        .set(bearer(bob.session))
        .send({ summary: 'Images ready', progressPct: 20 })
        .expect(201);
      const detail = await http()
        .get(`/api/v1/tasks/${id}`)
        .set(bearer(admin.session));
      expect(detail.body.data.assignees).toMatchObject([
        { id: alice.id, progressPct: 80 },
        { id: bob.id, progressPct: 20 },
      ]);
      const listed = await http()
        .get(`/api/v1/tasks?projectId=${projectId}`)
        .set(bearer(admin.session));
      const row = listed.body.data.find((t: { id: string }) => t.id === id);
      expect(row.assignees).toMatchObject([
        { id: alice.id, progressPct: 80 },
        { id: bob.id, progressPct: 20 },
      ]);

      // Removing a project member with open tasks is blocked.
      await http()
        .delete(`/api/v1/projects/${projectId}/members/${bob.id}`)
        .set(bearer(admin.session))
        .expect(400);

      await http()
        .put(`/api/v1/tasks/${id}/assignees`)
        .set(bearer(admin.session))
        .send({ userIds: [alice.id] })
        .expect(200);
      const history = await http()
        .get(`/api/v1/tasks/${id}/assignment-history`)
        .set(bearer(alice.session))
        .expect(200);
      expect(
        history.body.data.map((h: { action: string; user: { id: string } }) => [
          h.action,
          h.user.id,
        ]),
      ).toEqual([
        ['ADDED', alice.id],
        ['ADDED', bob.id],
        ['REMOVED', bob.id],
      ]);
      // Bob can be removed from the project now.
      await http()
        .delete(`/api/v1/projects/${projectId}/members/${bob.id}`)
        .set(bearer(admin.session))
        .expect(200);
    });
  });

  describe('comments', () => {
    it('lets project members comment; authors edit, authors and Admin delete', async () => {
      const id = (await createTask()).body.data.id;
      const posted = await http()
        .post(`/api/v1/tasks/${id}/comments`)
        .set(bearer(bob.session))
        .send({ body: 'Which font?' })
        .expect(201);
      const commentId = posted.body.data[0].id;
      await http()
        .patch(`/api/v1/tasks/${id}/comments/${commentId}`)
        .set(bearer(alice.session))
        .send({ body: 'Hacked' })
        .expect(403);
      await http()
        .delete(`/api/v1/tasks/${id}/comments/${commentId}`)
        .set(bearer(alice.session))
        .expect(403);
      const edited = await http()
        .patch(`/api/v1/tasks/${id}/comments/${commentId}`)
        .set(bearer(bob.session))
        .send({ body: 'Which font size?' })
        .expect(200);
      expect(edited.body.data[0]).toMatchObject({
        body: 'Which font size?',
        canEdit: true,
      });
      expect(edited.body.data[0].editedAt).not.toBeNull();
      const deleted = await http()
        .delete(`/api/v1/tasks/${id}/comments/${commentId}`)
        .set(bearer(admin.session))
        .expect(200);
      expect(deleted.body.data[0]).toMatchObject({
        body: null,
        canEdit: false,
      });
      await http()
        .post(`/api/v1/tasks/${id}/comments`)
        .set(bearer(carol.session))
        .send({ body: 'Hi' })
        .expect(404);
    });
  });

  describe('dates, calendar and archived projects', () => {
    it('flags overdue tasks and lists due dates in the calendar', async () => {
      await createTask({ title: 'Late', dueDate: '2020-01-01' }).expect(201);
      await createTask({ title: 'Future', dueDate: '2099-01-01' }).expect(201);
      const overdue = await http()
        .get('/api/v1/tasks?overdue=true')
        .set(bearer(alice.session))
        .expect(200);
      expect(overdue.body.data.map((t: { title: string }) => t.title)).toEqual([
        'Late',
      ]);
      expect(overdue.body.data[0].isOverdue).toBe(true);

      await http()
        .post(`/api/v1/projects/${projectId}/milestones`)
        .set(bearer(admin.session))
        .send({ title: 'Kick-off', dueDate: '2020-01-15' })
        .expect(201);
      const calendar = await http()
        .get('/api/v1/calendar?from=2020-01-01&to=2020-01-31')
        .set(bearer(bob.session))
        .expect(200);
      expect(
        calendar.body.data.map((i: { kind: string; title: string }) => [
          i.kind,
          i.title,
        ]),
      ).toEqual([
        ['task', 'Late'],
        ['milestone', 'Kick-off'],
      ]);
      const none = await http()
        .get('/api/v1/calendar?from=2020-01-01&to=2020-01-31')
        .set(bearer(carol.session))
        .expect(200);
      expect(none.body.data).toHaveLength(0);
      await http()
        .get('/api/v1/calendar?from=2020-01-01&to=2020-12-31')
        .set(bearer(bob.session))
        .expect(400);
    });

    it('blocks milestone deletion while tasks use it, and freezes tasks of archived projects', async () => {
      const m = await http()
        .post(`/api/v1/projects/${projectId}/milestones`)
        .set(bearer(admin.session))
        .send({ title: 'Launch' })
        .expect(201);
      const id = (await createTask({ milestoneId: m.body.data.id })).body.data
        .id;
      await http()
        .delete(`/api/v1/projects/${projectId}/milestones/${m.body.data.id}`)
        .set(bearer(admin.session))
        .expect(400);

      await http()
        .post(`/api/v1/projects/${projectId}/archive`)
        .set(bearer(admin.session))
        .expect(200);
      const frozen = await http()
        .get(`/api/v1/tasks/${id}`)
        .set(bearer(alice.session))
        .expect(200);
      expect(frozen.body.data.allowedActions).toEqual([]);
      await act(id, 'start', alice).expect(400);
      await createTask().expect(400);
    });
  });
});
