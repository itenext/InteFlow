/**
 * Creates the first (and only) Admin account.
 *
 *   npm run admin:create -- --email admin@intenext.com --name "Your Name"
 *
 * Prints a temporary password once. Sign in with it; InteFlow then asks
 * you to choose your own password. Refuses to run if an active Admin exists.
 */
import path from 'node:path';
import { parseArgs } from 'node:util';
import { config as loadEnv } from 'dotenv';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import { PasswordService } from '../auth/password.service.js';

loadEnv({
  path: path.resolve(import.meta.dirname, '../../../../.env'),
  quiet: true,
});

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      email: { type: 'string' },
      name: { type: 'string' },
    },
  });
  const email = values.email?.trim().toLowerCase();
  const name = values.name?.trim();

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !name) {
    console.error(
      'Usage: npm run admin:create -- --email admin@example.com --name "Full Name"',
    );
    return 1;
  }
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL is not set. Copy .env.example to .env first.');
    return 1;
  }

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });
  const passwords = new PasswordService();

  try {
    const existingAdmin = await prisma.user.findFirst({
      where: { role: 'ADMIN', isActive: true },
    });
    if (existingAdmin) {
      console.error(
        `An active Admin already exists (${existingAdmin.email}). InteFlow Version 1 has one Admin.`,
      );
      return 1;
    }
    if (await prisma.user.findUnique({ where: { email } })) {
      console.error(`An account with the email ${email} already exists.`);
      return 1;
    }

    const temporaryPassword = passwords.generateTemporaryPassword();
    const passwordHash = await passwords.hash(temporaryPassword);

    const admin = await prisma.$transaction(async (tx) => {
      const [settings] = await tx.$queryRaw<{ max_active_users: number }[]>`
        SELECT max_active_users FROM organization_settings WHERE id = 1 FOR UPDATE`;
      const active = await tx.user.count({ where: { isActive: true } });
      if (settings && active >= settings.max_active_users) {
        throw new Error('The active-account limit has been reached.');
      }
      const created = await tx.user.create({
        data: {
          email,
          name,
          role: 'ADMIN',
          passwordHash,
          mustChangePassword: true,
        },
      });
      await tx.activityLog.create({
        data: {
          actorId: null,
          action: 'admin.bootstrapped',
          entityType: 'user',
          entityId: created.id,
          after: { email, name, role: 'ADMIN' },
        },
      });
      return created;
    });

    console.log('');
    console.log('Admin account created.');
    console.log(`  Email:              ${admin.email}`);
    console.log(`  Temporary password: ${temporaryPassword}`);
    console.log('');
    console.log(
      'Sign in at http://localhost:3000/login with this password. You will be asked to choose your own.',
    );
    console.log('This password is shown only once.');
    return 0;
  } finally {
    await prisma.$disconnect();
  }
}

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  },
);
