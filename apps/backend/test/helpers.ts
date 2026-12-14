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

/** Empties every table except organization_settings (reset to defaults). */
export async function resetDatabase(prisma: PrismaService): Promise<void> {
  await prisma.$executeRawUnsafe(
    'ALTER TABLE activity_logs DISABLE TRIGGER activity_logs_no_truncate',
  );
  try {
    await prisma.$executeRawUnsafe(
      'TRUNCATE activity_logs, refresh_tokens, users CASCADE',
    );
  } finally {
    await prisma.$executeRawUnsafe(
      'ALTER TABLE activity_logs ENABLE TRIGGER activity_logs_no_truncate',
    );
  }
  await prisma.organizationSettings.update({
    where: { id: 1 },
    data: { maxActiveUsers: 10 },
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
