import path from 'node:path';
import { config as loadEnv } from 'dotenv';

loadEnv({
  path: path.resolve(import.meta.dirname, '../../../../.env'),
  quiet: true,
});

/**
 * E2E tests never touch your development data: they use a separate
 * database named "<your database>_test" (or TEST_DATABASE_URL if set).
 */
export function testDatabaseUrl(): string {
  if (process.env.TEST_DATABASE_URL) {
    return process.env.TEST_DATABASE_URL;
  }
  const base = process.env.DATABASE_URL;
  if (!base) {
    throw new Error(
      'DATABASE_URL is not set. Copy .env.example to .env (or set TEST_DATABASE_URL).',
    );
  }
  const url = new URL(base);
  const dbName = url.pathname.replace(/^\//, '');
  url.pathname = `/${dbName.endsWith('_test') ? dbName : `${dbName}_test`}`;
  return url.toString();
}
