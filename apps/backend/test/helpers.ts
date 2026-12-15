import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { CLIENT_HEADER, CLIENT_HEADER_VALUE } from '@inteflow/shared';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PasswordService } from '../src/auth/password.service.js';
import { PrismaService } from '../src/database/prisma.service.js';
import type { Role } from '../src/generated/prisma/client.js';

export const CLIENT = { [CLIENT_HEADER]: CLIENT_HEADER_VALUE };
export const PASSWORD = 'Str0ng-test-password';

export async function createTestApp(): Promise<INestApplication<App>> {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleRef.createNestApplication<INestApplication<App>>();
  configureApp(app);
  await app.init();
  return app;
}

/** Append-only tables whose TRUNCATE trigger is paused while resetting. */
const PROTECTED = [
  ['activity_logs', 'activity_logs_no_truncate'],
  ['task_reviews', 'task_reviews_no_truncate'],
] as const;

/** Empties every table except organization_settings (reset to defaults). */
export async function resetDatabase(prisma: PrismaService): Promise<void> {
  for (const [table, trigger] of PROTECTED) {
    await prisma.$executeRawUnsafe(
      `ALTER TABLE ${table} DISABLE TRIGGER ${trigger}`,
    );
  }
  try {
    await prisma.$executeRawUnsafe(
      'TRUNCATE activity_logs, task_reviews, refresh_tokens, users CASCADE',
    );
  } finally {
    for (const [table, trigger] of PROTECTED) {
      await prisma.$executeRawUnsafe(
        `ALTER TABLE ${table} ENABLE TRIGGER ${trigger}`,
      );
    }
  }
  await prisma.organizationSettings.update({
    where: { id: 1 },
    data: {
      maxActiveUsers: 10,
      organizationName: 'Intenext Solutions',
      defaultTimezone: 'Asia/Kolkata',
    },
  });
}

let counter = 0;
const passwords = new PasswordService();
let passwordHash: Promise<string> | undefined;

export async function createUser(
  prisma: PrismaService,
  options: {
    role?: Role;
    email?: string;
    isActive?: boolean;
    mustChangePassword?: boolean;
  } = {},
) {
  counter += 1;
  passwordHash ??= passwords.hash(PASSWORD);
  const isActive = options.isActive ?? true;
  return prisma.user.create({
    data: {
      email: options.email ?? `user${counter}-${Date.now()}@test.local`,
      name: `Test User ${counter}`,
      role: options.role ?? 'MEMBER',
      passwordHash: await passwordHash,
      isActive,
      deactivatedAt: isActive ? null : new Date(),
      mustChangePassword: options.mustChangePassword ?? false,
    },
  });
}

export interface Session {
  accessToken: string;
  cookie: string;
}

export async function login(
  app: INestApplication<App>,
  email: string,
  password = PASSWORD,
): Promise<Session> {
  const res = await request(app.getHttpServer())
    .post('/api/v1/auth/login')
    .send({ email, password })
    .expect(200);
  return {
    accessToken: res.body.data.accessToken,
    cookie: refreshCookie(res.headers['set-cookie']),
  };
}

/** The "inteflow_rt=..." part of a Set-Cookie header. */
export function refreshCookie(
  setCookie: string | string[] | undefined,
): string {
  const all = Array.isArray(setCookie)
    ? setCookie
    : setCookie
      ? [setCookie]
      : [];
  const found = all.find((c) => c.startsWith('inteflow_rt='));
  if (!found) throw new Error('No refresh cookie in response');
  return found.split(';')[0]!;
}

export const bearer = (session: Session) => ({
  Authorization: `Bearer ${session.accessToken}`,
});
