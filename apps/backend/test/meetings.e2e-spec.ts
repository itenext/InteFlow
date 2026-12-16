import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { MeetingRemindersService } from '../src/meetings/meeting-reminders.service.js';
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

const HOUR = 60 * 60 * 1000;
const inHours = (h: number) => new Date(Date.now() + h * HOUR).toISOString();

describe('Meetings (e2e)', () => {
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

  const types = async (who: Person, type: string) =>
    (
      (
        await http()
          .get('/api/v1/notifications')
          .set(bearer(who.session))
          .expect(200)
      ).body.data as { type: string; title: string }[]
    ).filter((n) => n.type === type);

  const schedule = (who: Person, body: object, status = 201) =>
    http()
      .post('/api/v1/meetings')
      .set(bearer(who.session))
      .send({
        title: 'Sprint planning',
        startsAt: inHours(24),
        endsAt: inHours(25),
        ...body,
      })
      .expect(status);

  it('schedules a project meeting for people who can see the project', async () => {
    const people = await http()
      .get(`/api/v1/meetings/people?projectId=${projectId}`)
      .set(bearer(alice.session))
      .expect(200);
    expect(people.body.data.map((p: { id: string }) => p.id).sort()).toEqual(
      [admin.id, alice.id, bob.id].sort(),
    );
    await http()
      .get(`/api/v1/meetings/people?projectId=${projectId}`)
      .set(bearer(outsider.session))
      .expect(404);

    // Validation: times, link, invitees.
    await schedule(alice, { endsAt: inHours(23) }, 400);
    await schedule(alice, { startsAt: inHours(-3), endsAt: inHours(-2) }, 400);
    await schedule(alice, { endsAt: inHours(40) }, 400);
    await schedule(alice, { videoUrl: 'http://meet.google.com/abc' }, 400);
    await schedule(alice, { videoUrl: 'javascript:alert(1)' }, 400);
    await schedule(
      alice,
      { projectId, attendeeIds: [bob.id, outsider.id] },
      400,
    );

    const created = await schedule(alice, {
      projectId,
      agenda: '1. Scope\n2. Estimates',
      videoUrl: 'https://meet.google.com/abc-defg-hij',
      attendeeIds: [bob.id, alice.id],
    });
    const meeting = created.body.data;
    expect(meeting).toMatchObject({
      organizer: { id: alice.id },
      project: { key: 'WEB' },
      cancelled: false,
      canEdit: true,
    });
    // The organizer is not an attendee of their own meeting.
    expect(meeting.attendees).toEqual([
      { user: expect.objectContaining({ id: bob.id }), response: 'PENDING' },
    ]);
    expect(await types(bob, 'MEETING_INVITED')).toHaveLength(1);

    // Visible to the organizer, the attendees and the Admin only.
    await http()
      .get(`/api/v1/meetings/${meeting.id}`)
      .set(bearer(outsider.session))
      .expect(404);
    for (const who of [alice, bob, admin]) {
      const list = await http()
        .get('/api/v1/meetings')
        .set(bearer(who.session))
        .expect(200);
      expect(list.body.data.map((m: { id: string }) => m.id)).toEqual([
        meeting.id,
      ]);
    }
    const none = await http()
      .get('/api/v1/meetings')
      .set(bearer(outsider.session))
      .expect(200);
    expect(none.body.data).toHaveLength(0);
    const past = await http()
      .get('/api/v1/meetings?range=past')
      .set(bearer(alice.session))
      .expect(200);
    expect(past.body.data).toHaveLength(0);
    const calendar = await http()
      .get(
        `/api/v1/meetings?from=${inHours(0)}&to=${encodeURIComponent(inHours(48))}`,
      )
      .set(bearer(bob.session))
      .expect(200);
    expect(calendar.body.data).toHaveLength(1);

    // Meetings stay out of the project's activity feed.
    const activity = await http()
      .get(`/api/v1/projects/${projectId}/activity`)
      .set(bearer(bob.session))
      .expect(200);
    expect(JSON.stringify(activity.body.data)).not.toContain('Sprint planning');
  });

  it('lets only the organizer or Admin change it, and tells people', async () => {
    const meeting = (
      await schedule(alice, { projectId, attendeeIds: [bob.id] })
    ).body.data;
    await http()
      .patch(`/api/v1/meetings/${meeting.id}`)
      .set(bearer(bob.session))
      .send({ title: 'Mine now' })
      .expect(403);

    await http()
      .patch(`/api/v1/meetings/${meeting.id}`)
      .set(bearer(alice.session))
      .send({ startsAt: inHours(26), endsAt: inHours(27) })
      .expect(200);
    expect(await types(bob, 'MEETING_UPDATED')).toHaveLength(1);

    // The Admin adds themself; only they get an invitation.
    const edited = await http()
      .patch(`/api/v1/meetings/${meeting.id}`)
      .set(bearer(admin.session))
      .send({ attendeeIds: [bob.id, admin.id] })
      .expect(200);
    expect(edited.body.data.attendees).toHaveLength(2);
    expect(await types(admin, 'MEETING_INVITED')).toHaveLength(0); // own action
    expect(await types(bob, 'MEETING_INVITED')).toHaveLength(1);

    const cancelled = await http()
      .post(`/api/v1/meetings/${meeting.id}/cancel`)
      .set(bearer(alice.session))
      .expect(200);
    expect(cancelled.body.data).toMatchObject({
      cancelled: true,
      canEdit: false,
    });
    expect(await types(bob, 'MEETING_CANCELLED')).toHaveLength(1);
    await http()
      .patch(`/api/v1/meetings/${meeting.id}`)
      .set(bearer(alice.session))
      .send({ title: 'Back on' })
      .expect(400);
    await http()
      .post(`/api/v1/meetings/${meeting.id}/respond`)
      .set(bearer(bob.session))
      .send({ response: 'ACCEPTED' })
      .expect(400);
  });

  it('keeps replies, minutes and action items, and turns items into tasks', async () => {
    const meeting = (
      await schedule(alice, { projectId, attendeeIds: [bob.id] })
    ).body.data;
    const url = `/api/v1/meetings/${meeting.id}`;

    const replied = await http()
      .post(`${url}/respond`)
      .set(bearer(bob.session))
      .send({ response: 'ACCEPTED' })
      .expect(200);
    expect(replied.body.data.myResponse).toBe('ACCEPTED');
    await http()
      .post(`${url}/respond`)
      .set(bearer(alice.session))
      .send({ response: 'DECLINED' })
      .expect(403);

    const minutes = await http()
      .put(`${url}/minutes`)
      .set(bearer(bob.session))
      .send({ minutes: 'Agreed on the new header.' })
      .expect(200);
    expect(minutes.body.data).toMatchObject({
      minutes: 'Agreed on the new header.',
      minutesUpdatedBy: { id: bob.id },
    });
    await http()
      .put(`${url}/minutes`)
      .set(bearer(outsider.session))
      .send({ minutes: 'x' })
      .expect(404);

    await http()
      .post(`${url}/action-items`)
      .set(bearer(alice.session))
      .send({ text: 'Help', assigneeId: outsider.id })
      .expect(400);
    const added = await http()
      .post(`${url}/action-items`)
      .set(bearer(alice.session))
      .send({
        text: 'Build the new header',
        assigneeId: bob.id,
        dueDate: '2026-12-31',
      })
      .expect(201);
    const item = added.body.data.actionItems[0];
    expect(item).toMatchObject({
      text: 'Build the new header',
      assignee: { id: bob.id },
      dueDate: '2026-12-31',
      task: null,
    });

    // Only the Admin creates tasks.
    await http()
      .post(`${url}/action-items/${item.id}/task`)
      .set(bearer(alice.session))
      .send({})
      .expect(403);
    const converted = await http()
      .post(`${url}/action-items/${item.id}/task`)
      .set(bearer(admin.session))
      .send({})
      .expect(201);
    const task = converted.body.data.actionItems[0].task;
    expect(task.ref).toBe('WEB-1');
    const detail = await http()
      .get(`/api/v1/tasks/${task.id}`)
      .set(bearer(bob.session))
      .expect(200);
    expect(detail.body.data).toMatchObject({
      title: 'Build the new header',
      dueDate: '2026-12-31',
    });
    expect(detail.body.data.assignees.map((a: { id: string }) => a.id)).toEqual(
      [bob.id],
    );
    await http()
      .post(`${url}/action-items/${item.id}/task`)
      .set(bearer(admin.session))
      .send({})
      .expect(400);
    await http()
      .delete(`${url}/action-items/${item.id}`)
      .set(bearer(alice.session))
      .expect(400);

    // A meeting without a project needs one chosen for the task.
    const loose = (await schedule(alice, { attendeeIds: [outsider.id] })).body
      .data;
    const looseItem = (
      await http()
        .post(`/api/v1/meetings/${loose.id}/action-items`)
        .set(bearer(outsider.session))
        .send({ text: 'Write the notes' })
        .expect(201)
    ).body.data.actionItems[0];
    await http()
      .post(`/api/v1/meetings/${loose.id}/action-items/${looseItem.id}/task`)
      .set(bearer(admin.session))
      .send({})
      .expect(400);
    await http()
      .post(`/api/v1/meetings/${loose.id}/action-items/${looseItem.id}/task`)
      .set(bearer(admin.session))
      .send({ projectId })
      .expect(201);
    // Only its author, the organizer or the Admin can delete an item.
    const other = (
      await http()
        .post(`/api/v1/meetings/${loose.id}/action-items`)
        .set(bearer(outsider.session))
        .send({ text: 'Book a room' })
        .expect(201)
    ).body.data.actionItems[1];
    await http()
      .delete(`/api/v1/meetings/${loose.id}/action-items/${other.id}`)
      .set(bearer(alice.session))
      .expect(200);
  });

  it('reminds people once, shortly before it starts', async () => {
    const meeting = (
      await schedule(alice, {
        startsAt: inHours(0.1),
        endsAt: inHours(1),
        attendeeIds: [bob.id, outsider.id],
      })
    ).body.data;
    await http()
      .post(`/api/v1/meetings/${meeting.id}/respond`)
      .set(bearer(outsider.session))
      .send({ response: 'DECLINED' })
      .expect(200);
    const reminders = app.get(MeetingRemindersService);
    expect(await reminders.run()).toBe(1);
    expect(await reminders.run()).toBe(0);
    expect(await types(bob, 'MEETING_REMINDER')).toHaveLength(1);
    expect(await types(alice, 'MEETING_REMINDER')).toHaveLength(1);
    expect(await types(outsider, 'MEETING_REMINDER')).toHaveLength(0);

    // Moving it sends the reminder again at the new time.
    await http()
      .patch(`/api/v1/meetings/${meeting.id}`)
      .set(bearer(alice.session))
      .send({ startsAt: inHours(0.2), endsAt: inHours(1) })
      .expect(200);
    expect(await reminders.run()).toBe(1);
  });
});
