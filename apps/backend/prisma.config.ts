import path from 'node:path';
import { config as loadEnv } from 'dotenv';
import { defineConfig } from 'prisma/config';

// One .env file at the repository root serves every app.
loadEnv({ path: path.resolve(import.meta.dirname, '../../.env'), quiet: true });

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    // Not required for `prisma generate` (CI builds run without a database).
    // Commands that touch the database fail clearly when it is missing.
    url: process.env.DATABASE_URL ?? '',
  },
});
