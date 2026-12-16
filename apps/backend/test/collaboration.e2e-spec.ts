import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { REALTIME_PATH } from '@inteflow/shared';
import { io, type Socket } from 'socket.io-client';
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

describe('Collaboration: notifications, messages, announcements, files (e2e)', () => {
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
    return { id: user.id, session: await login(app, user.email) };
  };

  beforeAll(async () => {
    app = await createTestApp();
    await app.listen(0);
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

  const createTask = async (assigneeIds: string[]) =>
    (
      await http()
        .post('/api/v1/tasks')
        .set(bearer(admin.session))
        .send({ projectId, title: 'Build the header', assigneeIds })
        .expect(201)
    ).body.data as { id: string };

  const notifications = async (who: Person) =>
    (
      await http()
        .get('/api/v1/notifications')
        .set(bearer(who.session))
        .expect(200)
    ).body.data as {
      id: string;
      type: string;
      title: string;
      readAt: string | null;
    }[];

  const counts = async (who: Person) =>
    (
      await http()
        .get('/api/v1/unread-counts')
        .set(bearer(who.session))
        .expect(200)
    ).body.data as {
      notifications: number;
      messages: number;
      announcements: number;
    };

  /** Asks for an upload link, sends the bytes, confirms. */
  const upload = async (
    who: Person,
    ownerType: string,
    ownerId: string | undefined,
    content = Buffer.from('hello world'),
    fileName = 'notes.txt',
  ) => {
    const ticket = await http()
      .post('/api/v1/attachments/upload-url')
      .set(bearer(who.session))
      .send({ ownerType, ownerId, fileName, sizeBytes: content.length })
      .expect(201);
    const { upload: target, attachment } = ticket.body.data;
    await http()
      .put(target.url)
      .set('Content-Type', target.headers['Content-Type'])
      .send(content)
      .expect(204);
    await http()
      .post(`/api/v1/attachments/${attachment.id}/complete`)
      .set(bearer(who.session))
      .expect(200);
    return attachment.id as string;
  };

  describe('notifications', () => {
    it('tells assignees, the Admin and authors about task events, and only them', async () => {
      const task = await createTask([alice.id]);

      const aliceList = await notifications(alice);
      expect(aliceList).toHaveLength(2); // added to project + assigned
      expect(aliceList[0]!.type).toBe('TASK_ASSIGNED');
      expect(aliceList[0]!.title).toContain('WEB-1');
      expect(await notifications(outsider)).toHaveLength(0);
      // The actor is never notified about their own action.
      expect(await notifications(admin)).toHaveLength(0);

      await http()
        .post(`/api/v1/tasks/${task.id}/start`)
        .set(bearer(alice.session))
        .expect(200);
      await http()
        .post(`/api/v1/tasks/${task.id}/submit-review`)
        .set(bearer(alice.session))
        .send({ summary: 'Done' })
        .expect(200);
      const adminList = await notifications(admin);
      expect(adminList.map((n) => n.type)).toEqual(['TASK_SUBMITTED']);

      await http()
        .post(`/api/v1/tasks/${task.id}/review`)
        .set(bearer(admin.session))
        .send({ decision: 'REQUEST_CHANGES', feedback: 'Fix the colours' })
        .expect(200);
      const latest = (await notifications(alice))[0]!;
      expect(latest.type).toBe('TASK_CHANGES_REQUESTED');
      expect(latest.title).toContain('Fix the colours');
    });

    it('counts unread, marks read, and keeps notifications private', async () => {
      await createTask([alice.id]);
      expect((await counts(alice)).notifications).toBe(2);
      const [first] = await notifications(alice);

      // Someone else cannot read or mark it.
      await http()
        .post(`/api/v1/notifications/${first!.id}/read`)
        .set(bearer(bob.session))
        .expect(404);

      await http()
        .post(`/api/v1/notifications/${first!.id}/read`)
        .set(bearer(alice.session))
        .expect(200);
      expect((await counts(alice)).notifications).toBe(1);
      await http()
        .post('/api/v1/notifications/read-all')
        .set(bearer(alice.session))
        .expect(200);
      expect((await counts(alice)).notifications).toBe(0);
      const unread = await http()
        .get('/api/v1/notifications?unread=true')
        .set(bearer(alice.session))
        .expect(200);
      expect(unread.body.data).toHaveLength(0);
    });
  });

  describe('messages', () => {
    it('gives each project one conversation, visible to its members only', async () => {
      const list = await http()
        .get('/api/v1/conversations')
        .set(bearer(alice.session))
        .expect(200);
      expect(list.body.data).toHaveLength(1);
      const conversation = list.body.data[0];
      expect(conversation.type).toBe('PROJECT');
      expect(conversation.project.key).toBe('WEB');

      const sent = await http()
        .post(`/api/v1/conversations/${conversation.id}/messages`)
        .set(bearer(alice.session))
        .send({ body: '  Hello team  ' })
        .expect(201);
      expect(sent.body.data.body).toBe('Hello team');

      // Outsiders cannot read or write it.
      await http()
        .get(`/api/v1/conversations/${conversation.id}/messages`)
        .set(bearer(outsider.session))
        .expect(404);
      await http()
        .post(`/api/v1/conversations/${conversation.id}/messages`)
        .set(bearer(outsider.session))
        .send({ body: 'hi' })
        .expect(404);
      const outsiderList = await http()
        .get('/api/v1/conversations')
        .set(bearer(outsider.session))
        .expect(200);
      expect(outsiderList.body.data).toHaveLength(0);

      // Unread for Bob and the Admin, not for Alice.
      expect((await counts(bob)).messages).toBe(1);
      expect((await counts(admin)).messages).toBe(1);
      expect((await counts(alice)).messages).toBe(0);
      await http()
        .post(`/api/v1/conversations/${conversation.id}/read`)
        .set(bearer(bob.session))
        .expect(204);
      expect((await counts(bob)).messages).toBe(0);

      // A removed member loses access immediately.
      await http()
        .delete(`/api/v1/projects/${projectId}/members/${bob.id}`)
        .set(bearer(admin.session))
        .expect(200);
      await http()
        .get(`/api/v1/conversations/${conversation.id}/messages`)
        .set(bearer(bob.session))
        .expect(404);
    });

    it('opens one direct conversation per pair and controls deletion', async () => {
      const opened = await http()
        .post('/api/v1/conversations/direct')
        .set(bearer(alice.session))
        .send({ userId: bob.id })
        .expect(200);
      const again = await http()
        .post('/api/v1/conversations/direct')
        .set(bearer(bob.session))
        .send({ userId: alice.id })
        .expect(200);
      expect(again.body.data.id).toBe(opened.body.data.id);
      expect(opened.body.data.otherUser.id).toBe(bob.id);
      expect(again.body.data.otherUser.id).toBe(alice.id);

      const id = opened.body.data.id as string;
      await http()
        .get(`/api/v1/conversations/${id}/messages`)
        .set(bearer(outsider.session))
        .expect(404);
      // Even the Admin cannot read other people's direct messages.
      await http()
        .get(`/api/v1/conversations/${id}/messages`)
        .set(bearer(admin.session))
        .expect(404);

      const msg = await http()
        .post(`/api/v1/conversations/${id}/messages`)
        .set(bearer(alice.session))
        .send({ body: 'Lunch?' })
        .expect(201);
      await http()
        .delete(`/api/v1/messages/${msg.body.data.id}`)
        .set(bearer(bob.session))
        .expect(403);
      await http()
        .delete(`/api/v1/messages/${msg.body.data.id}`)
        .set(bearer(alice.session))
        .expect(204);
      const after = await http()
        .get(`/api/v1/conversations/${id}/messages`)
        .set(bearer(bob.session))
        .expect(200);
      expect(after.body.data[0]).toMatchObject({ deleted: true, body: '' });

      await http()
        .post('/api/v1/conversations/direct')
        .set(bearer(alice.session))
        .send({ userId: alice.id })
        .expect(400);
      await http()
        .post(`/api/v1/conversations/${id}/messages`)
        .set(bearer(alice.session))
        .send({ body: '   ' })
        .expect(400);
    });

    it('makes conversations read-only for archived projects and deactivated people', async () => {
      const direct = await http()
        .post('/api/v1/conversations/direct')
        .set(bearer(alice.session))
        .send({ userId: bob.id })
        .expect(200);
      await http()
        .post(`/api/v1/users/${bob.id}/deactivate`)
        .set(bearer(admin.session))
        .expect(200);
      const view = await http()
        .get(`/api/v1/conversations/${direct.body.data.id}`)
        .set(bearer(alice.session))
        .expect(200);
      expect(view.body.data.canSend).toBe(false);
      await http()
        .post(`/api/v1/conversations/${direct.body.data.id}/messages`)
        .set(bearer(alice.session))
        .send({ body: 'hi' })
        .expect(400);

      const conversation = await prisma.conversation.findUniqueOrThrow({
        where: { projectId },
      });
      await http()
        .post(`/api/v1/projects/${projectId}/archive`)
        .set(bearer(admin.session))
        .expect(200);
      await http()
        .post(`/api/v1/conversations/${conversation.id}/messages`)
        .set(bearer(admin.session))
        .send({ body: 'hi' })
        .expect(400);
    });

    it('pages older messages and catches up after a time', async () => {
      const conversation = await prisma.conversation.findUniqueOrThrow({
        where: { projectId },
      });
      const ids: string[] = [];
      for (let i = 1; i <= 5; i += 1) {
        const res = await http()
          .post(`/api/v1/conversations/${conversation.id}/messages`)
          .set(bearer(alice.session))
          .send({ body: `m${i}` })
          .expect(201);
        ids.push(res.body.data.id);
      }
      const latest = await http()
        .get(`/api/v1/conversations/${conversation.id}/messages?limit=2`)
        .set(bearer(bob.session))
        .expect(200);
      expect(latest.body.data.map((m: { body: string }) => m.body)).toEqual([
        'm4',
        'm5',
      ]);
      const older = await http()
        .get(
          `/api/v1/conversations/${conversation.id}/messages?limit=2&before=${ids[3]}`,
        )
        .set(bearer(bob.session))
        .expect(200);
      expect(older.body.data.map((m: { body: string }) => m.body)).toEqual([
        'm2',
        'm3',
      ]);
    });
  });

  describe('mentions, threads and reactions', () => {
    let conversationId: string;
    const send = (who: Person, body: object, status = 201) =>
      http()
        .post(`/api/v1/conversations/${conversationId}/messages`)
        .set(bearer(who.session))
        .send(body)
        .expect(status);

    beforeEach(async () => {
      conversationId = (
        await prisma.conversation.findUniqueOrThrow({ where: { projectId } })
      ).id;
    });

    it('lists who can be mentioned and drops anyone who cannot read it', async () => {
      const members = await http()
        .get(`/api/v1/conversations/${conversationId}/members`)
        .set(bearer(alice.session))
        .expect(200);
      expect(members.body.data.map((m: { id: string }) => m.id).sort()).toEqual(
        [admin.id, alice.id, bob.id].sort(),
      );
      await http()
        .get(`/api/v1/conversations/${conversationId}/members`)
        .set(bearer(outsider.session))
        .expect(404);

      const sent = await send(alice, {
        body: '@Bob and @Outsider please look',
        mentionIds: [bob.id, outsider.id, alice.id],
      });
      expect(sent.body.data.mentions.map((m: { id: string }) => m.id)).toEqual([
        bob.id,
      ]);

      // Bob gets a mention (not a second "new messages" one); the outsider
      // gets nothing; the Admin gets the usual message notification.
      const about = async (who: Person) =>
        (await notifications(who))
          .map((n) => n.type)
          .filter((t) => t === 'MENTIONED' || t === 'MESSAGE_RECEIVED');
      expect(await about(bob)).toEqual(['MENTIONED']);
      expect(await about(outsider)).toEqual([]);
      expect(await about(admin)).toEqual(['MESSAGE_RECEIVED']);

      // Muting mentions is respected.
      await http()
        .put('/api/v1/notifications/preferences')
        .set(bearer(bob.session))
        .send({ muted: ['MENTIONED'] })
        .expect(200);
      await send(alice, { body: '@Bob again', mentionIds: [bob.id] });
      expect(
        (await notifications(bob)).filter((n) => n.type === 'MENTIONED'),
      ).toHaveLength(1);
    });

    it('keeps replies in one-level threads', async () => {
      const parent = (await send(alice, { body: 'Plan for Monday?' })).body
        .data;
      const reply = (
        await send(bob, { body: 'Looks good', parentId: parent.id })
      ).body.data;
      expect(reply.parentId).toBe(parent.id);
      // No replies to replies, and no replies to other conversations.
      await send(alice, { body: 'nested', parentId: reply.id }, 400);
      const direct = await http()
        .post('/api/v1/conversations/direct')
        .set(bearer(alice.session))
        .send({ userId: bob.id })
        .expect(200);
      await http()
        .post(`/api/v1/conversations/${direct.body.data.id}/messages`)
        .set(bearer(alice.session))
        .send({ body: 'x', parentId: parent.id })
        .expect(404);

      const main = await http()
        .get(`/api/v1/conversations/${conversationId}/messages`)
        .set(bearer(alice.session))
        .expect(200);
      expect(main.body.data).toHaveLength(1);
      expect(main.body.data[0]).toMatchObject({
        id: parent.id,
        replyCount: 1,
        lastReplyAt: reply.createdAt,
      });
      const thread = await http()
        .get(
          `/api/v1/conversations/${conversationId}/messages?thread=${parent.id}`,
        )
        .set(bearer(alice.session))
        .expect(200);
      expect(thread.body.data.map((m: { body: string }) => m.body)).toEqual([
        'Looks good',
      ]);
      await http()
        .get(
          `/api/v1/conversations/${conversationId}/messages?thread=${parent.id}`,
        )
        .set(bearer(outsider.session))
        .expect(404);

      // A deleted reply drops out of the count; a deleted parent takes no
      // new replies.
      await http()
        .delete(`/api/v1/messages/${reply.id}`)
        .set(bearer(bob.session))
        .expect(204);
      const recount = await http()
        .get(`/api/v1/conversations/${conversationId}/messages`)
        .set(bearer(alice.session))
        .expect(200);
      expect(recount.body.data[0].replyCount).toBe(0);
      await http()
        .delete(`/api/v1/messages/${parent.id}`)
        .set(bearer(alice.session))
        .expect(204);
      await send(bob, { body: 'late', parentId: parent.id }, 400);
    });

    it('toggles reactions from the allowed set', async () => {
      const message = (await send(alice, { body: 'Shipped!' })).body.data;
      const react = (who: Person, emoji: string, status = 200) =>
        http()
          .post(`/api/v1/messages/${message.id}/reactions`)
          .set(bearer(who.session))
          .send({ emoji })
          .expect(status);

      await react(bob, '🎉');
      const both = await react(admin, '🎉');
      expect(both.body.data).toEqual([
        {
          emoji: '🎉',
          users: [
            expect.objectContaining({ id: bob.id }),
            expect.objectContaining({ id: admin.id }),
          ],
        },
      ]);
      const off = await react(bob, '🎉');
      expect(off.body.data[0].users.map((u: { id: string }) => u.id)).toEqual([
        admin.id,
      ]);
      await react(bob, '💩', 400);
      await react(outsider, '👍', 404);

      const list = await http()
        .get(`/api/v1/conversations/${conversationId}/messages`)
        .set(bearer(alice.session))
        .expect(200);
      expect(list.body.data[0].reactions).toHaveLength(1);
    });

    it('notifies people mentioned in task comments, once', async () => {
      const task = await createTask([alice.id]);
      const people = await http()
        .get(`/api/v1/tasks/${task.id}/people`)
        .set(bearer(alice.session))
        .expect(200);
      expect(people.body.data.map((p: { id: string }) => p.id).sort()).toEqual(
        [admin.id, alice.id, bob.id].sort(),
      );
      await http()
        .get(`/api/v1/tasks/${task.id}/people`)
        .set(bearer(outsider.session))
        .expect(404);

      const posted = await http()
        .post(`/api/v1/tasks/${task.id}/comments`)
        .set(bearer(alice.session))
        .send({
          body: '@Bob can you check?',
          mentionIds: [bob.id, outsider.id],
        })
        .expect(201);
      const comment = posted.body.data[0];
      expect(comment.mentions.map((m: { id: string }) => m.id)).toEqual([
        bob.id,
      ]);
      expect(
        (await notifications(bob)).filter((n) => n.type === 'MENTIONED'),
      ).toHaveLength(1);
      expect(await notifications(outsider)).toHaveLength(0);

      // Editing notifies only people newly mentioned.
      await http()
        .patch(`/api/v1/tasks/${task.id}/comments/${comment.id}`)
        .set(bearer(alice.session))
        .send({
          body: '@Bob @Admin can you check?',
          mentionIds: [bob.id, admin.id],
        })
        .expect(200);
      expect(
        (await notifications(bob)).filter((n) => n.type === 'MENTIONED'),
      ).toHaveLength(1);
      expect(
        (await notifications(admin)).filter((n) => n.type === 'MENTIONED'),
      ).toHaveLength(1);
    });
  });

  describe('announcements', () => {
    it('lets only the Admin write; members see published ones and read receipts count', async () => {
      await http()
        .post('/api/v1/announcements')
        .set(bearer(alice.session))
        .send({ title: 'Holiday', body: 'Office closed' })
        .expect(403);
      const draft = await http()
        .post('/api/v1/announcements')
        .set(bearer(admin.session))
        .send({ title: 'Holiday', body: 'Office closed on Friday' })
        .expect(201);
      const id = draft.body.data.id as string;
      expect(draft.body.data.status).toBe('DRAFT');

      // Drafts are invisible to members.
      await http()
        .get(`/api/v1/announcements/${id}`)
        .set(bearer(alice.session))
        .expect(404);
      expect(
        (
          await http()
            .get('/api/v1/announcements')
            .set(bearer(alice.session))
            .expect(200)
        ).body.data,
      ).toHaveLength(0);

      await http()
        .post(`/api/v1/announcements/${id}/publish`)
        .set(bearer(admin.session))
        .expect(200);
      await http()
        .post(`/api/v1/announcements/${id}/publish`)
        .set(bearer(admin.session))
        .expect(400);
      expect((await counts(alice)).announcements).toBe(1);
      expect((await notifications(alice))[0]!.type).toBe(
        'ANNOUNCEMENT_PUBLISHED',
      );

      await http()
        .post(`/api/v1/announcements/${id}/read`)
        .set(bearer(alice.session))
        .expect(200);
      expect((await counts(alice)).announcements).toBe(0);
      // Reading the announcement also clears its notification.
      expect((await notifications(alice))[0]!.readAt).not.toBeNull();
      const adminView = await http()
        .get(`/api/v1/announcements/${id}`)
        .set(bearer(admin.session))
        .expect(200);
      expect(adminView.body.data).toMatchObject({
        readCount: 1,
        recipientCount: 3,
      });

      // Published announcements are archived, not deleted.
      await http()
        .delete(`/api/v1/announcements/${id}`)
        .set(bearer(admin.session))
        .expect(400);
      await http()
        .post(`/api/v1/announcements/${id}/archive`)
        .set(bearer(admin.session))
        .expect(200);
      await http()
        .get(`/api/v1/announcements/${id}`)
        .set(bearer(alice.session))
        .expect(404);
    });

    it('refuses past expiry times and deletes drafts', async () => {
      await http()
        .post('/api/v1/announcements')
        .set(bearer(admin.session))
        .send({
          title: 'Old news',
          body: 'x',
          expiresAt: '2020-01-01T00:00:00Z',
        })
        .expect(400);
      const draft = await http()
        .post('/api/v1/announcements')
        .set(bearer(admin.session))
        .send({ title: 'Typo draft', body: 'x' })
        .expect(201);
      await http()
        .delete(`/api/v1/announcements/${draft.body.data.id}`)
        .set(bearer(admin.session))
        .expect(204);
    });
  });

  describe('files', () => {
    it('uploads, lists and downloads a project file through short-lived links', async () => {
      const id = await upload(
        alice,
        'PROJECT',
        projectId,
        Buffer.from('spec v1'),
        'Spec ü.txt',
      );
      const list = await http()
        .get(`/api/v1/attachments?ownerType=PROJECT&ownerId=${projectId}`)
        .set(bearer(bob.session))
        .expect(200);
      expect(list.body.data).toHaveLength(1);
      expect(list.body.data[0]).toMatchObject({
        name: 'Spec ü.txt',
        mimeType: 'text/plain',
        sizeBytes: 7,
        canDelete: false,
      });

      const ticket = await http()
        .get(`/api/v1/attachments/${id}/download`)
        .set(bearer(bob.session))
        .expect(200);
      const file = await http().get(ticket.body.data.url).expect(200);
      expect(file.text).toBe('spec v1');
      expect(file.headers['content-disposition']).toContain('attachment;');
      expect(file.headers['content-disposition']).toContain(
        "UTF-8''Spec%20%C3%BC.txt",
      );

      // Outsiders: no list, no link.
      await http()
        .get(`/api/v1/attachments?ownerType=PROJECT&ownerId=${projectId}`)
        .set(bearer(outsider.session))
        .expect(404);
      await http()
        .get(`/api/v1/attachments/${id}/download`)
        .set(bearer(outsider.session))
        .expect(404);

      // A tampered link does nothing.
      const tampered = ticket.body.data.url.replace(/.$/, (c: string) =>
        c === 'A' ? 'B' : 'A',
      );
      await http().get(tampered).expect(404);
      // A download link cannot be used to upload.
      await http().put(ticket.body.data.url).send(Buffer.from('x')).expect(404);

      // Only the uploader or the Admin deletes.
      await http()
        .delete(`/api/v1/attachments/${id}`)
        .set(bearer(bob.session))
        .expect(400);
      await http()
        .delete(`/api/v1/attachments/${id}`)
        .set(bearer(alice.session))
        .expect(204);
      await http()
        .get(`/api/v1/attachments/${id}/download`)
        .set(bearer(alice.session))
        .expect(404);
    });

    it('refuses wrong types, oversized files and mismatched uploads', async () => {
      await http()
        .post('/api/v1/attachments/upload-url')
        .set(bearer(alice.session))
        .send({
          ownerType: 'PROJECT',
          ownerId: projectId,
          fileName: 'run.exe',
          sizeBytes: 10,
        })
        .expect(400);
      await http()
        .post('/api/v1/attachments/upload-url')
        .set(bearer(alice.session))
        .send({
          ownerType: 'PROJECT',
          ownerId: projectId,
          fileName: 'big.pdf',
          sizeBytes: 25 * 1024 * 1024 + 1,
        })
        .expect(400);
      await http()
        .post('/api/v1/attachments/upload-url')
        .set(bearer(outsider.session))
        .send({
          ownerType: 'PROJECT',
          ownerId: projectId,
          fileName: 'a.pdf',
          sizeBytes: 10,
        })
        .expect(404);
      await http()
        .post('/api/v1/attachments/upload-url')
        .set(bearer(alice.session))
        .send({
          ownerType: 'ANNOUNCEMENT',
          ownerId: projectId,
          fileName: 'a.pdf',
          sizeBytes: 10,
        })
        .expect(404);

      const ticket = await http()
        .post('/api/v1/attachments/upload-url')
        .set(bearer(alice.session))
        .send({
          ownerType: 'PROJECT',
          ownerId: projectId,
          fileName: 'a.txt',
          sizeBytes: 5,
        })
        .expect(201);
      // Not uploaded yet.
      await http()
        .post(`/api/v1/attachments/${ticket.body.data.attachment.id}/complete`)
        .set(bearer(alice.session))
        .expect(400);
      // More bytes than declared.
      await http()
        .put(ticket.body.data.upload.url)
        .send(Buffer.from('123456789'))
        .expect(400);
      // Nobody else can confirm it.
      await http()
        .post(`/api/v1/attachments/${ticket.body.data.attachment.id}/complete`)
        .set(bearer(bob.session))
        .expect(404);
    });

    it('attaches files to messages and progress updates only by their uploader', async () => {
      const conversation = await prisma.conversation.findUniqueOrThrow({
        where: { projectId },
      });
      const mine = await upload(alice, 'MESSAGE', undefined);
      const bobs = await upload(bob, 'MESSAGE', undefined);

      // A draft file is private to its uploader.
      await http()
        .get(`/api/v1/attachments/${mine}/download`)
        .set(bearer(bob.session))
        .expect(404);

      await http()
        .post(`/api/v1/conversations/${conversation.id}/messages`)
        .set(bearer(alice.session))
        .send({ attachmentIds: [bobs] })
        .expect(400);
      const sent = await http()
        .post(`/api/v1/conversations/${conversation.id}/messages`)
        .set(bearer(alice.session))
        .send({ body: 'See file', attachmentIds: [mine] })
        .expect(201);
      expect(sent.body.data.attachments).toHaveLength(1);
      await http()
        .get(`/api/v1/attachments/${mine}/download`)
        .set(bearer(bob.session))
        .expect(200);
      await http()
        .get(`/api/v1/attachments/${mine}/download`)
        .set(bearer(outsider.session))
        .expect(404);
      // Cannot be attached twice.
      await http()
        .post(`/api/v1/conversations/${conversation.id}/messages`)
        .set(bearer(alice.session))
        .send({ attachmentIds: [mine] })
        .expect(400);

      const task = await createTask([alice.id]);
      await http()
        .post(`/api/v1/tasks/${task.id}/start`)
        .set(bearer(alice.session))
        .expect(200);
      const shot = await upload(
        alice,
        'TASK_UPDATE',
        undefined,
        Buffer.from('png?'),
        'shot.png',
      );
      await http()
        .post(`/api/v1/tasks/${task.id}/updates`)
        .set(bearer(alice.session))
        .send({
          summary: 'Header done',
          progressPct: 50,
          attachmentIds: [shot],
        })
        .expect(201);
      const updates = await http()
        .get(`/api/v1/tasks/${task.id}/updates`)
        .set(bearer(bob.session))
        .expect(200);
      expect(updates.body.data[0].attachments[0]).toMatchObject({
        name: 'shot.png',
        mimeType: 'image/png',
      });
    });
  });

  describe('realtime', () => {
    const connect = (token: string) => {
      const server = app.getHttpServer() as unknown as {
        address(): AddressInfo;
      };
      const { port } = server.address();
      return io(`http://127.0.0.1:${port}`, {
        path: REALTIME_PATH,
        auth: { token },
        transports: ['websocket'],
        reconnection: false,
      });
    };
    const once = <T>(socket: Socket, event: string) =>
      new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`No ${event}`)), 5000);
        socket.once(event, (payload: T) => {
          clearTimeout(timer);
          resolve(payload);
        });
      });

    it('pushes notifications and messages to the right people only', async () => {
      const aliceSocket = connect(alice.session.accessToken);
      const outsiderSocket = connect(outsider.session.accessToken);
      await Promise.all([
        once(aliceSocket, 'connect'),
        once(outsiderSocket, 'connect'),
      ]);
      let outsiderGot = 0;
      // Online status is shared with everyone; nothing else should arrive.
      outsiderSocket.onAny((event: string) => {
        if (event !== 'presence:update') outsiderGot += 1;
      });
      try {
        const notification = once<{ type: string }>(
          aliceSocket,
          'notification:new',
        );
        await createTask([alice.id]);
        expect((await notification).type).toBeDefined();

        const conversation = await prisma.conversation.findUniqueOrThrow({
          where: { projectId },
        });
        const message = once<{ body: string; canDelete: boolean }>(
          aliceSocket,
          'message:new',
        );
        await http()
          .post(`/api/v1/conversations/${conversation.id}/messages`)
          .set(bearer(bob.session))
          .send({ body: 'Live!' })
          .expect(201);
        expect(await message).toMatchObject({
          body: 'Live!',
          canDelete: false,
        });
        await new Promise((r) => setTimeout(r, 200));
        expect(outsiderGot).toBe(0);
      } finally {
        aliceSocket.close();
        outsiderSocket.close();
      }
    });

    it('shares who is online and who is typing', async () => {
      const presence = async () =>
        (
          await http()
            .get('/api/v1/presence')
            .set(bearer(alice.session))
            .expect(200)
        ).body.data.online as string[];
      const bobSocket = connect(bob.session.accessToken);
      let aliceSocket: Socket | undefined;
      try {
        // Bob first hears about himself, then about Alice.
        await once(bobSocket, 'presence:update');
        const online = once<{ userId: string; online: boolean }>(
          bobSocket,
          'presence:update',
        );
        aliceSocket = connect(alice.session.accessToken);
        expect(await online).toEqual({ userId: alice.id, online: true });
        expect(await presence()).toEqual(
          expect.arrayContaining([alice.id, bob.id]),
        );

        const conversation = await prisma.conversation.findUniqueOrThrow({
          where: { projectId },
        });
        const typing = once<{ user: { id: string }; parentId: null }>(
          bobSocket,
          'typing',
        );
        await http()
          .post(`/api/v1/conversations/${conversation.id}/typing`)
          .set(bearer(alice.session))
          .send({})
          .expect(204);
        expect(await typing).toMatchObject({
          user: { id: alice.id },
          parentId: null,
        });
        await http()
          .post(`/api/v1/conversations/${conversation.id}/typing`)
          .set(bearer(outsider.session))
          .send({})
          .expect(404);

        const offline = once<{ userId: string; online: boolean }>(
          bobSocket,
          'presence:update',
        );
        aliceSocket.close();
        expect(await offline).toEqual({ userId: alice.id, online: false });
        expect(await presence()).not.toContain(alice.id);
      } finally {
        aliceSocket?.close();
        bobSocket.close();
      }
    });

    it('refuses connections without a valid token', async () => {
      const socket = connect('not-a-token');
      try {
        await once(socket, 'disconnect');
      } finally {
        socket.close();
      }
    });
  });
});
