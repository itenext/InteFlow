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
  PASSWORD,
  refreshCookie,
  resetDatabase,
} from './helpers.js';

describe('Authentication (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('login', () => {
    it('signs in with valid credentials and sets a secure refresh cookie', async () => {
      const user = await createUser(prisma);
      const res = await http()
        .post('/api/v1/auth/login')
        .send({ email: user.email.toUpperCase(), password: PASSWORD })
        .expect(200);

      expect(res.body.data.accessToken).toEqual(expect.any(String));
      expect(res.body.data.expiresIn).toBe(900);
      expect(res.body.data.user).toMatchObject({
        id: user.id,
        email: user.email,
        role: 'MEMBER',
      });
      expect(res.body.data.user.passwordHash).toBeUndefined();
      expect(JSON.stringify(res.body)).not.toContain('argon2');

      const cookie = [res.headers['set-cookie']].flat().join(';');
      expect(cookie).toMatch(/inteflow_rt=/);
      expect(cookie).toMatch(/HttpOnly/i);
      expect(cookie).toMatch(/SameSite=Strict/i);

      const saved = await prisma.user.findUniqueOrThrow({
        where: { id: user.id },
      });
      expect(saved.lastLoginAt).not.toBeNull();
      expect(
        await prisma.activityLog.count({
          where: { action: 'auth.login', entityId: user.id },
        }),
      ).toBe(1);
    });

    it('rejects a wrong password and an unknown email with the same message', async () => {
      const user = await createUser(prisma);
      const wrong = await http()
        .post('/api/v1/auth/login')
        .send({ email: user.email, password: 'not-the-password' })
        .expect(401);
      const unknown = await http()
        .post('/api/v1/auth/login')
        .send({ email: 'nobody@test.local', password: 'whatever-password' })
        .expect(401);
      expect(wrong.body.error.message).toBe('Invalid email or password.');
      expect(unknown.body.error.message).toBe(wrong.body.error.message);
    });

    it('does not let a deactivated account sign in', async () => {
      const user = await createUser(prisma, { isActive: false });
      const res = await http()
        .post('/api/v1/auth/login')
        .send({ email: user.email, password: PASSWORD })
        .expect(403);
      expect(res.body.error.message).toMatch(/deactivated/);
    });

    it('validates the request body', async () => {
      const res = await http()
        .post('/api/v1/auth/login')
        .send({ email: 'not-an-email', password: 'x', role: 'ADMIN' })
        .expect(400);
      expect(res.body.error.details).toEqual(
        expect.arrayContaining([
          'Enter a valid email address',
          'property role should not exist',
        ]),
      );
    });

    it('rate-limits repeated sign-in attempts for the same email', async () => {
      const user = await createUser(prisma);
      for (let i = 0; i < 10; i += 1) {
        await http()
          .post('/api/v1/auth/login')
          .send({ email: user.email, password: 'wrong-password' })
          .expect(401);
      }
      await http()
        .post('/api/v1/auth/login')
        .send({ email: user.email, password: PASSWORD })
        .expect(429);
    });
  });

  describe('protected routes', () => {
    it('requires a valid access token', async () => {
      await http().get('/api/v1/auth/me').expect(401);
      await http()
        .get('/api/v1/auth/me')
        .set('Authorization', 'Bearer not.a.token')
        .expect(401);
    });

    it('returns the signed-in user from /auth/me', async () => {
      const user = await createUser(prisma);
      const session = await login(app, user.email);
      const res = await http()
        .get('/api/v1/auth/me')
        .set(bearer(session))
        .expect(200);
      expect(res.body.data).toMatchObject({ id: user.id, email: user.email });
    });

    it('blocks an existing token as soon as the account is deactivated', async () => {
      const user = await createUser(prisma);
      const session = await login(app, user.email);
      await prisma.user.update({
        where: { id: user.id },
        data: { isActive: false, deactivatedAt: new Date() },
      });
      await http().get('/api/v1/auth/me').set(bearer(session)).expect(401);
    });
  });

  describe('refresh tokens', () => {
    it('rotates the refresh token on every use', async () => {
      const user = await createUser(prisma);
      const session = await login(app, user.email);

      const first = await http()
        .post('/api/v1/auth/refresh')
        .set(CLIENT)
        .set('Cookie', session.cookie)
        .expect(200);
      const rotated = refreshCookie(first.headers['set-cookie']);
      expect(rotated).not.toBe(session.cookie);
      expect(first.body.data.accessToken).toEqual(expect.any(String));

      await http()
        .post('/api/v1/auth/refresh')
        .set(CLIENT)
        .set('Cookie', rotated)
        .expect(200);
    });

    it('revokes the whole session when an old refresh token is reused', async () => {
      const user = await createUser(prisma);
      const session = await login(app, user.email);

      const first = await http()
        .post('/api/v1/auth/refresh')
        .set(CLIENT)
        .set('Cookie', session.cookie)
        .expect(200);
      const rotated = refreshCookie(first.headers['set-cookie']);

      // Someone replays the old token: rejected, and the family is revoked.
      await http()
        .post('/api/v1/auth/refresh')
        .set(CLIENT)
        .set('Cookie', session.cookie)
        .expect(401);
      await http()
        .post('/api/v1/auth/refresh')
        .set(CLIENT)
        .set('Cookie', rotated)
        .expect(401);

      expect(
        await prisma.activityLog.count({
          where: { action: 'auth.refresh_token_reuse', entityId: user.id },
        }),
      ).toBeGreaterThanOrEqual(1);
    });

    it('rejects an expired refresh token', async () => {
      const user = await createUser(prisma);
      const session = await login(app, user.email);
      await prisma.refreshToken.updateMany({
        where: { userId: user.id },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      await http()
        .post('/api/v1/auth/refresh')
        .set(CLIENT)
        .set('Cookie', session.cookie)
        .expect(401);
    });

    it('requires the client header (CSRF protection)', async () => {
      const user = await createUser(prisma);
      const session = await login(app, user.email);
      await http()
        .post('/api/v1/auth/refresh')
        .set('Cookie', session.cookie)
        .expect(403);
    });

    it('logout revokes the refresh token', async () => {
      const user = await createUser(prisma);
      const session = await login(app, user.email);
      await http()
        .post('/api/v1/auth/logout')
        .set(CLIENT)
        .set('Cookie', session.cookie)
        .expect(200);
      await http()
        .post('/api/v1/auth/refresh')
        .set(CLIENT)
        .set('Cookie', session.cookie)
        .expect(401);
    });
  });

  describe('temporary passwords', () => {
    it('allows only me, change-password and logout until the password is changed', async () => {
      const user = await createUser(prisma, { mustChangePassword: true });
      const session = await login(app, user.email);

      await http().get('/api/v1/auth/me').set(bearer(session)).expect(200);
      const blocked = await http()
        .get('/api/v1/users/directory')
        .set(bearer(session))
        .expect(403);
      expect(blocked.body.error.message).toMatch(/temporary password/);

      const changed = await http()
        .post('/api/v1/auth/change-password')
        .set(bearer(session))
        .send({
          currentPassword: PASSWORD,
          newPassword: 'A-brand-new-passw0rd',
        })
        .expect(200);
      expect(changed.body.data.user.mustChangePassword).toBe(false);

      const fresh = { accessToken: changed.body.data.accessToken, cookie: '' };
      await http()
        .get('/api/v1/users/directory')
        .set(bearer(fresh))
        .expect(200);
    });

    it('changing the password signs out other sessions and old tokens', async () => {
      const user = await createUser(prisma);
      const other = await login(app, user.email);
      const current = await login(app, user.email);

      await new Promise((resolve) => setTimeout(resolve, 1100));
      await http()
        .post('/api/v1/auth/change-password')
        .set(bearer(current))
        .send({
          currentPassword: PASSWORD,
          newPassword: 'Another-passw0rd-123',
        })
        .expect(200);

      await http().get('/api/v1/auth/me').set(bearer(other)).expect(401);
      await http()
        .post('/api/v1/auth/refresh')
        .set(CLIENT)
        .set('Cookie', other.cookie)
        .expect(401);
      await http()
        .post('/api/v1/auth/login')
        .send({ email: user.email, password: 'Another-passw0rd-123' })
        .expect(200);
    });

    it('rejects a wrong current password and a short new one', async () => {
      const user = await createUser(prisma);
      const session = await login(app, user.email);
      await http()
        .post('/api/v1/auth/change-password')
        .set(bearer(session))
        .send({
          currentPassword: 'wrong-password',
          newPassword: 'Long-enough-pass-1',
        })
        .expect(400);
      await http()
        .post('/api/v1/auth/change-password')
        .set(bearer(session))
        .send({ currentPassword: PASSWORD, newPassword: 'short' })
        .expect(400);
    });
  });
});
