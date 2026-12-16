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

interface Detail {
  id: string;
  ref: string;
  status: string;
  dueDate: string | null;
  startDate: string | null;
  labels: { id: string; name: string }[];
  checklist: { done: number; total: number } | null;
  checklistItems: { id: string; text: string; done: boolean }[];
  blocked: boolean;
  blockedBy: { id: string; ref: string }[];
  blocking: { id: string; ref: string }[];
  watching: boolean;
  watchers: { id: string }[];
  recurrence: string | null;
  recurredFrom: { id: string } | null;
  nextOccurrence: { id: string; ref: string } | null;
  assignees: { id: string }[];
  allowedActions: string[];
}

describe('Better tasks (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let admin: Person;
  let alice: Person;
  let bob: Person;
  let outsider: Person;
  let projectId: string;
  let otherProjectId: string;
  const http = () => request(app.getHttpServer());

  const person = async (role: 'ADMIN' | 'MEMBER' = 'MEMBER') => {
    const user = await createUser(prisma, { role });
    return {
      id: user.id,
      name: user.name,
      session: await login(app, user.email),
    };
  };

  const project = async (key: string, memberIds: string[]) =>
    (
      await http()
        .post('/api/v1/projects')
        .set(bearer(admin.session))
        .send({ name: `Project ${key}`, key, ownerId: admin.id, memberIds })
        .expect(201)
    ).body.data.id as string;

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
    projectId = await project('WEB', [alice.id, bob.id]);
    otherProjectId = await project('APP', [outsider.id]);
  });

  afterAll(async () => {
    await app.close();
  });

  const newTask = async (body: object = {}, pid = projectId) =>
    (
      await http()
        .post('/api/v1/tasks')
        .set(bearer(admin.session))
        .send({ projectId: pid, title: 'Build the page', ...body })
        .expect(201)
    ).body.data as Detail;

  const get = async (who: Person, id: string) =>
    (
      await http()
        .get(`/api/v1/tasks/${id}`)
        .set(bearer(who.session))
        .expect(200)
    ).body.data as Detail;

  const call = (
    method: 'post' | 'patch' | 'put' | 'delete',
    path: string,
    who: Person,
    body: object = {},
  ) => http()[method](`/api/v1${path}`).set(bearer(who.session)).send(body);

  /** Takes a task through the workflow to Completed. */
  const complete = async (id: string, assignee: Person) => {
    await call('post', `/tasks/${id}/start`, assignee).expect(200);
    await call('post', `/tasks/${id}/submit-review`, assignee, {
      summary: 'Done',
    }).expect(200);
    await call('post', `/tasks/${id}/review`, admin, {
      decision: 'APPROVE',
    }).expect(200);
  };

  const notifications = async (who: Person, type: string) =>
    (
      (
        await http()
          .get('/api/v1/notifications')
          .set(bearer(who.session))
          .expect(200)
      ).body.data as { type: string; entityId: string; title: string }[]
    ).filter((n) => n.type === type);

  it('lets assignees and the Admin keep a checklist', async () => {
    const task = await newTask({ assigneeIds: [alice.id] });
    expect(task.checklist).toBeNull();
    expect(task.allowedActions).toContain('checklist');

    // Alice (assignee) adds and ticks; Bob (member, not assigned) cannot.
    let d = (
      await call('post', `/tasks/${task.id}/checklist`, alice, {
        text: 'Write copy',
      }).expect(201)
    ).body.data as Detail;
    d = (
      await call('post', `/tasks/${task.id}/checklist`, admin, {
        text: 'Add images',
      }).expect(201)
    ).body.data as Detail;
    expect(d.checklistItems.map((i) => i.text)).toEqual([
      'Write copy',
      'Add images',
    ]);
    await call('post', `/tasks/${task.id}/checklist`, bob, {
      text: 'Nope',
    }).expect(400);
    await call('post', `/tasks/${task.id}/checklist`, alice, {
      text: '   ',
    }).expect(400);
    expect((await get(bob, task.id)).allowedActions).not.toContain('checklist');

    const first = d.checklistItems[0]!.id;
    d = (
      await call('patch', `/tasks/${task.id}/checklist/${first}`, alice, {
        done: true,
      }).expect(200)
    ).body.data as Detail;
    expect(d.checklist).toEqual({ done: 1, total: 2 });
    const list = (
      await http()
        .get(`/api/v1/tasks?projectId=${projectId}`)
        .set(bearer(alice.session))
        .expect(200)
    ).body.data as Detail[];
    expect(list[0]!.checklist).toEqual({ done: 1, total: 2 });

    // Items of another task are not reachable through this one.
    const other = await newTask({ assigneeIds: [alice.id] });
    await call('patch', `/tasks/${other.id}/checklist/${first}`, alice, {
      done: false,
    }).expect(404);

    d = (
      await call(
        'delete',
        `/tasks/${task.id}/checklist/${d.checklistItems[1]!.id}`,
        admin,
      ).expect(200)
    ).body.data as Detail;
    expect(d.checklist).toEqual({ done: 1, total: 1 });

    // Completed tasks are read-only.
    await complete(task.id, alice);
    await call('post', `/tasks/${task.id}/checklist`, admin, {
      text: 'Late',
    }).expect(400);
  });

  it('links blocked tasks, refuses cycles and tells people when they are unblocked', async () => {
    const design = await newTask({ title: 'Design', assigneeIds: [alice.id] });
    const build = await newTask({ title: 'Build', assigneeIds: [bob.id] });
    const deploy = await newTask({ title: 'Deploy', assigneeIds: [bob.id] });
    const elsewhere = await newTask({ title: 'Other' }, otherProjectId);

    await call('post', `/tasks/${build.id}/blocked-by`, alice, {
      taskId: design.id,
    }).expect(403);
    let d = (
      await call('post', `/tasks/${build.id}/blocked-by`, admin, {
        taskId: design.id,
      }).expect(201)
    ).body.data as Detail;
    expect(d.blocked).toBe(true);
    expect(d.blockedBy.map((t) => t.ref)).toEqual([design.ref]);
    await call('post', `/tasks/${build.id}/blocked-by`, admin, {
      taskId: design.id,
    }).expect(409);
    await call('post', `/tasks/${deploy.id}/blocked-by`, admin, {
      taskId: build.id,
    }).expect(201);

    // Same project only, not itself, no cycles (direct or indirect).
    await call('post', `/tasks/${build.id}/blocked-by`, admin, {
      taskId: elsewhere.id,
    }).expect(400);
    await call('post', `/tasks/${build.id}/blocked-by`, admin, {
      taskId: build.id,
    }).expect(400);
    await call('post', `/tasks/${design.id}/blocked-by`, admin, {
      taskId: deploy.id,
    }).expect(400);

    expect((await get(alice, design.id)).blocking.map((t) => t.ref)).toEqual([
      build.ref,
    ]);

    // Design approved: Build is unblocked and Bob hears about it; Deploy still waits.
    await complete(design.id, alice);
    expect((await get(bob, build.id)).blocked).toBe(false);
    expect((await get(bob, deploy.id)).blocked).toBe(true);
    const unblocked = await notifications(bob, 'TASK_UNBLOCKED');
    expect(unblocked.map((n) => n.entityId)).toEqual([build.id]);

    d = (
      await call(
        'delete',
        `/tasks/${deploy.id}/blocked-by/${build.id}`,
        admin,
      ).expect(200)
    ).body.data as Detail;
    expect(d.blockedBy).toEqual([]);
    const activity = (
      await http()
        .get(`/api/v1/projects/${projectId}/activity`)
        .set(bearer(admin.session))
        .expect(200)
    ).body.data as { summary: string }[];
    expect(
      activity.some((a) => a.summary.includes(`blocked by ${design.ref}`)),
    ).toBe(true);
  });

  it('lets the Admin manage labels and filter tasks by them', async () => {
    await call('post', `/projects/${projectId}/labels`, alice, {
      name: 'Bug',
      color: 'red',
    }).expect(403);
    let labels = (
      await call('post', `/projects/${projectId}/labels`, admin, {
        name: 'Bug',
        color: 'red',
      }).expect(201)
    ).body.data as { id: string; name: string }[];
    await call('post', `/projects/${projectId}/labels`, admin, {
      name: 'bug',
      color: 'amber',
    }).expect(409);
    await call('post', `/projects/${projectId}/labels`, admin, {
      name: 'Pink',
      color: 'pink',
    }).expect(400);
    labels = (
      await call('post', `/projects/${projectId}/labels`, admin, {
        name: 'Design',
        color: 'violet',
      }).expect(201)
    ).body.data;
    const bug = labels.find((l) => l.name === 'Bug')!;
    const design = labels.find((l) => l.name === 'Design')!;
    const appLabel = (
      (
        await call('post', `/projects/${otherProjectId}/labels`, admin, {
          name: 'Mobile',
          color: 'sky',
        }).expect(201)
      ).body.data as { id: string }[]
    )[0]!;

    // Members see the labels; outsiders get 404.
    await http()
      .get(`/api/v1/projects/${projectId}/labels`)
      .set(bearer(alice.session))
      .expect(200);
    await http()
      .get(`/api/v1/projects/${projectId}/labels`)
      .set(bearer(outsider.session))
      .expect(404);

    const a = await newTask({ labelIds: [bug.id] });
    const b = await newTask();
    expect(a.labels.map((l) => l.name)).toEqual(['Bug']);
    await call('post', '/tasks', admin, {
      projectId,
      title: 'Wrong label',
      labelIds: [appLabel.id],
    }).expect(400);

    await call('put', `/tasks/${b.id}/labels`, alice, {
      labelIds: [design.id],
    }).expect(403);
    const d = (
      await call('put', `/tasks/${b.id}/labels`, admin, {
        labelIds: [design.id, bug.id],
      }).expect(200)
    ).body.data as Detail;
    expect(d.labels.map((l) => l.name)).toEqual(['Bug', 'Design']);

    const filtered = (
      await http()
        .get(`/api/v1/tasks?labelId=${design.id}`)
        .set(bearer(alice.session))
        .expect(200)
    ).body.data as Detail[];
    expect(filtered.map((t) => t.id)).toEqual([b.id]);

    // Renaming keeps it on tasks; deleting removes it from them.
    await call('patch', `/labels/${bug.id}`, admin, {
      name: 'Defect',
      color: 'orange',
    }).expect(200);
    expect((await get(alice, a.id)).labels.map((l) => l.name)).toEqual([
      'Defect',
    ]);
    await call('delete', `/labels/${bug.id}`, admin).expect(200);
    expect((await get(alice, a.id)).labels).toEqual([]);
  });

  it('lets anyone who can see a task watch it', async () => {
    const task = await newTask({ assigneeIds: [alice.id] });
    let d = (await call('put', `/tasks/${task.id}/watch`, bob).expect(200)).body
      .data as Detail;
    expect(d.watching).toBe(true);
    expect(d.watchers.map((w) => w.id)).toEqual([bob.id]);
    await call('put', `/tasks/${task.id}/watch`, bob).expect(200); // again: fine
    await call('put', `/tasks/${task.id}/watch`, outsider).expect(404);

    await call('post', `/tasks/${task.id}/comments`, alice, {
      body: 'Started on it',
    }).expect(201);
    expect(await notifications(bob, 'TASK_COMMENTED')).toHaveLength(1);
    await complete(task.id, alice);
    expect(await notifications(bob, 'TASK_APPROVED')).toHaveLength(1);

    d = (await call('delete', `/tasks/${task.id}/watch`, bob).expect(200)).body
      .data as Detail;
    expect(d.watching).toBe(false);
    await call('post', `/tasks/${task.id}/comments`, alice, {
      body: 'One more thing',
    }).expect(201);
    expect(await notifications(bob, 'TASK_COMMENTED')).toHaveLength(1);
  });

  it('creates the next occurrence of a repeating task when it is approved', async () => {
    await call('post', '/tasks', admin, {
      projectId,
      title: 'Weekly report',
      recurrence: 'WEEKLY',
    }).expect(400); // needs a due date
    await call('post', '/tasks', admin, {
      projectId,
      title: 'Weekly report',
      recurrence: 'YEARLY',
      dueDate: '2027-01-31',
    }).expect(400);

    const label = (
      (
        await call('post', `/projects/${projectId}/labels`, admin, {
          name: 'Routine',
          color: 'gray',
        }).expect(201)
      ).body.data as { id: string }[]
    )[0]!;
    const task = await newTask({
      title: 'Monthly invoice run',
      recurrence: 'MONTHLY',
      startDate: '2027-01-25',
      dueDate: '2027-01-31',
      assigneeIds: [alice.id, bob.id],
      labelIds: [label.id],
    });
    await call('post', `/tasks/${task.id}/checklist`, alice, {
      text: 'Export the sheet',
    }).expect(201);
    const item = (await get(alice, task.id)).checklistItems[0]!;
    await call('patch', `/tasks/${task.id}/checklist/${item.id}`, alice, {
      done: true,
    }).expect(200);
    // Removing the due date of a repeating task is refused.
    await call('patch', `/tasks/${task.id}`, admin, { dueDate: null }).expect(
      400,
    );

    // Bob's account is deactivated before the approval.
    await prisma.user.update({
      where: { id: bob.id },
      data: { isActive: false, deactivatedAt: new Date() },
    });

    await complete(task.id, alice);
    const done = await get(alice, task.id);
    expect(done.nextOccurrence).not.toBeNull();
    const next = await get(alice, done.nextOccurrence!.id);
    expect(next).toMatchObject({
      status: 'TODO',
      recurrence: 'MONTHLY',
      startDate: '2027-02-25',
      dueDate: '2027-02-28',
      recurredFrom: { id: task.id },
      checklist: { done: 0, total: 1 },
    });
    expect(next.assignees.map((a) => a.id)).toEqual([alice.id]);
    expect(next.labels.map((l) => l.id)).toEqual([label.id]);
    expect(
      (await notifications(alice, 'TASK_ASSIGNED')).some(
        (n) => n.entityId === next.id,
      ),
    ).toBe(true);

    // Reopened and approved again: still only one next occurrence.
    await call('post', `/tasks/${task.id}/reopen`, admin, {
      reason: 'Missed a client',
    }).expect(200);
    await call('post', `/tasks/${task.id}/submit-review`, alice, {
      summary: 'Fixed',
    }).expect(200);
    await call('post', `/tasks/${task.id}/review`, admin, {
      decision: 'APPROVE',
    }).expect(200);
    expect(
      await prisma.task.count({ where: { recurredFromId: task.id } }),
    ).toBe(1);

    // Turning repetition off stops it.
    await call('patch', `/tasks/${next.id}`, admin, {
      recurrence: null,
    }).expect(200);
    await complete(next.id, alice);
    expect((await get(alice, next.id)).nextOccurrence).toBeNull();
  });
});
