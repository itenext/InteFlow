/**
 * Recovery when the Admin forgets their password. Run on the server:
 *
 *   npm run admin:reset-password
 *
 * Prints a new temporary password once and signs the Admin out everywhere.
 * Needs direct database access, so only someone who runs the server can use it.
 */
import path from 'node:path';
import { config as loadEnv } from 'dotenv';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import { PasswordService } from '../auth/password.service.js';

loadEnv({
  path: path.resolve(import.meta.dirname, '../../../../.env'),
  quiet: true,
});

async function main(): Promise<number> {
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL is not set. Copy .env.example to .env first.');
    return 1;
  }
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });
  const passwords = new PasswordService();
  try {
    const admin = await prisma.user.findFirst({
      where: { role: 'ADMIN', isActive: true },
    });
    if (!admin) {
      console.error('No active Admin found. Use npm run admin:create.');
      return 1;
    }
    const temporaryPassword = passwords.generateTemporaryPassword();
    const passwordHash = await passwords.hash(temporaryPassword);
    await prisma.$transaction([
      prisma.user.update({
        where: { id: admin.id },
        data: {
          passwordHash,
          mustChangePassword: true,
          passwordChangedAt: new Date(),
        },
      }),
      prisma.refreshToken.updateMany({
        where: { userId: admin.id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
      prisma.activityLog.create({
        data: {
          actorId: null,
          action: 'user.credentials_reset',
          entityType: 'user',
          entityId: admin.id,
          metadata: { via: 'cli' },
        },
      }),
    ]);
    console.log('');
    console.log('Admin password reset.');
    console.log(`  Email:              ${admin.email}`);
    console.log(`  Temporary password: ${temporaryPassword}`);
    console.log('');
    console.log('Sign in with it; you will be asked to choose a new password.');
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
