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

const HOUR = 3600_000;
const inHours = (h: number) => new Date(Date.now() + h * HOUR).toISOString();

describe('Global search (e2e)', () => {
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

  const search = async (who: Person, q: string, kind?: string) =>
    (
      await http()
        .get('/api/v1/search')
        .query(kind ? { q, kind } : { q })
        .set(bearer(who.session))
        .expect(200)
    ).body.data;

  const project = async (name: string, key: string, memberIds: string[]) =>
    (
      await http()
        .post('/api/v1/projects')
        .set(bearer(admin.session))
        .send({ name, key, ownerId: admin.id, memberIds })
        .expect(201)
    ).body.data.id as string;

  const task = async (pid: string, title: string, description?: string) =>
    (
      await http()
        .post('/api/v1/tasks')
        .set(bearer(admin.session))
        .send({ projectId: pid, title, description })
        .expect(201)
    ).body.data;

  const conversationOf = async (who: Person, pid: string) => {
    const list = await http()
      .get('/api/v1/conversations')
      .set(bearer(who.session))
      .expect(200);
    return (
      list.body.data as { id: string; project: { id: string } | null }[]
    ).find((c) => c.project?.id === pid)!.id;
  };

  const say = async (who: Person, conversationId: string, body: string) =>
    (
      await http()
        .post(`/api/v1/conversations/${conversationId}/messages`)
        .set(bearer(who.session))
        .send({ body })
        .expect(201)
    ).body.data;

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
    projectId = await project('Website relaunch', 'WEB', [alice.id, bob.id]);
    otherProjectId = await project('Payroll system', 'PAY', [outsider.id]);
  });

  afterAll(async () => {
    await app.close();
  });

  it('finds each kind, only where the person can see it', async () => {
    const login = await task(
      projectId,
      'Fix the login page',
      'Users see a 500',
    );
    await task(otherProjectId, 'Login for payroll', 'Private to PAY');

    const web = await conversationOf(alice, projectId);
    await say(alice, web, 'The login page is broken on Safari');
    const pay = await conversationOf(outsider, otherProjectId);
    await say(outsider, pay, 'Payroll login works');

    await http()
      .post(`/api/v1/projects/${projectId}/docs`)
      .set(bearer(alice.session))
      .send({ title: 'Release notes', body: '## Login\nNew login screen.' })
      .expect(201);
    await http()
      .post(`/api/v1/projects/${otherProjectId}/docs`)
      .set(bearer(outsider.session))
      .send({ title: 'Payroll login guide' })
      .expect(201);

    await http()
      .post('/api/v1/meetings')
      .set(bearer(alice.session))
      .send({
        title: 'Login review',
        startsAt: inHours(24),
        endsAt: inHours(25),
        attendeeIds: [bob.id],
      })
      .expect(201);
    await http()
      .post('/api/v1/meetings')
      .set(bearer(outsider.session))
      .send({
        title: 'Login secrets',
        startsAt: inHours(24),
        endsAt: inHours(25),
      })
      .expect(201);

    // Alice: her project's task, message and page, and her own meeting.
    const mine = await search(alice, 'login');
    expect(mine.tasks.map((t: { ref: string }) => t.ref)).toEqual(['WEB-1']);
    expect(mine.tasks[0].project.key).toBe('WEB');
    expect(mine.messages).toHaveLength(1);
    expect(mine.messages[0]).toMatchObject({
      conversationId: web,
      where: 'Website relaunch',
      direct: false,
      inThread: false,
      sender: { id: alice.id },
      snippet: 'The login page is broken on Safari',
    });
    expect(mine.docs).toHaveLength(1);
    expect(mine.docs[0]).toMatchObject({
      title: 'Release notes',
      snippet: 'Login New login screen.',
    });
    expect(mine.meetings.map((m: { title: string }) => m.title)).toEqual([
      'Login review',
    ]);
    expect(mine.projects).toEqual([]);

    // Bob is invited; the outsider sees only the PAY things.
    expect((await search(bob, 'login')).meetings).toHaveLength(1);
    const theirs = await search(outsider, 'login');
    expect(theirs.tasks.map((t: { ref: string }) => t.ref)).toEqual(['PAY-1']);
    expect(theirs.messages.map((m: { snippet: string }) => m.snippet)).toEqual([
      'Payroll login works',
    ]);
    expect(theirs.docs.map((d: { title: string }) => d.title)).toEqual([
      'Payroll login guide',
    ]);
    expect(theirs.meetings.map((m: { title: string }) => m.title)).toEqual([
      'Login secrets',
    ]);

    // The Admin sees everything, including meetings they are not invited to.
    const all = await search(admin, 'login');
    expect(all.tasks).toHaveLength(2);
    expect(all.messages).toHaveLength(2);
    expect(all.docs).toHaveLength(2);
    expect(all.meetings).toHaveLength(2);

    // Projects by name or key.
    expect(
      (await search(alice, 'web')).projects.map((p: { key: string }) => p.key),
    ).toEqual(['WEB']);
    expect((await search(alice, 'payroll')).projects).toEqual([]);
    expect(
      (await search(admin, 'payroll')).projects.map(
        (p: { key: string }) => p.key,
      ),
    ).toEqual(['PAY']);

    // A task ref finds that task; descriptions are searched too.
    expect(
      (await search(alice, 'web-1')).tasks.map((t: { id: string }) => t.id),
    ).toEqual([login.id]);
    expect((await search(alice, 'PAY-1')).tasks).toEqual([]);
    expect((await search(alice, 'a 500')).tasks).toHaveLength(1);
  });

  it('needs every word, in any order, and treats % and _ as text', async () => {
    await task(projectId, 'Bug on the login page');
    await task(projectId, 'Login button colour');
    await task(projectId, 'Discount of 50% at checkout');
    await task(projectId, 'Ship 500 units');

    const titles = async (q: string) =>
      (await search(alice, q, 'tasks')).tasks.map(
        (t: { title: string }) => t.title,
      );
    expect(await titles('login bug')).toEqual(['Bug on the login page']);
    expect(await titles('PAGE  login')).toEqual(['Bug on the login page']);
    expect(await titles('50%')).toEqual(['Discount of 50% at checkout']);
    expect(await titles('5_0')).toEqual([]);
  });

  it('puts title matches first and limits each kind', async () => {
    await task(projectId, 'Deploy notes', 'Mentions the invoice once');
    for (let i = 1; i <= 6; i += 1)
      await task(projectId, `Other ${i}`, 'invoice');
    await task(projectId, 'Invoice export');

    const all = await search(alice, 'invoice');
    expect(all.tasks).toHaveLength(5);
    expect(all.tasks[0].title).toBe('Invoice export');
    // Other kinds were searched too (and are empty).
    expect(all.projects).toEqual([]);

    const only = await search(alice, 'invoice', 'tasks');
    expect(only.tasks).toHaveLength(8);
    expect(only.messages).toEqual([]);
  });

  it('leaves out deleted messages and pages, and projects a member left', async () => {
    const web = await conversationOf(alice, projectId);
    const message = await say(alice, web, 'Secret roadmap draft');
    await http()
      .delete(`/api/v1/messages/${message.id}`)
      .set(bearer(alice.session))
      .expect((res) => expect(res.status).toBeLessThan(300));
    const page = await http()
      .post(`/api/v1/projects/${projectId}/docs`)
      .set(bearer(alice.session))
      .send({ title: 'Roadmap draft' })
      .expect(201);
    expect((await search(alice, 'roadmap')).docs).toHaveLength(1);
    await http()
      .delete(`/api/v1/docs/${page.body.data.id}`)
      .set(bearer(alice.session))
      .expect((res) => expect(res.status).toBeLessThan(300));
    const after = await search(alice, 'roadmap');
    expect(after.messages).toEqual([]);
    expect(after.docs).toEqual([]);

    // Removed from the project: its tasks and chat are no longer found.
    await task(projectId, 'Roadmap review');
    await say(bob, web, 'roadmap meeting tomorrow');
    expect((await search(bob, 'roadmap')).tasks).toHaveLength(1);
    await http()
      .delete(`/api/v1/projects/${projectId}/members/${bob.id}`)
      .set(bearer(admin.session))
      .expect((res) => expect(res.status).toBeLessThan(300));
    const gone = await search(bob, 'roadmap');
    expect(gone.tasks).toEqual([]);
    expect(gone.messages).toEqual([]);
    expect(gone.projects).toEqual([]);
  });

  it('finds direct messages for their two people only, named by the other', async () => {
    const direct = await http()
      .post('/api/v1/conversations/direct')
      .set(bearer(alice.session))
      .send({ userId: bob.id })
      .expect((res) => expect(res.status).toBeLessThan(300));
    await say(alice, direct.body.data.id, 'Lunch at noon?');

    const forBob = await search(bob, 'lunch');
    expect(forBob.messages).toHaveLength(1);
    expect(forBob.messages[0]).toMatchObject({
      direct: true,
      where: alice.name,
    });
    expect((await search(alice, 'lunch')).messages[0].where).toBe(bob.name);
    expect((await search(outsider, 'lunch')).messages).toEqual([]);
  });

  it('refuses short, long and unknown queries, and needs a session', async () => {
    const get = (query: object) =>
      http().get('/api/v1/search').query(query).set(bearer(alice.session));
    await get({ q: ' a ' }).expect(400);
    await get({}).expect(400);
    await get({ q: 'x'.repeat(101) }).expect(400);
    await get({ q: 'login', kind: 'users' }).expect(400);
    await http().get('/api/v1/search').query({ q: 'login' }).expect(401);
  });
});
