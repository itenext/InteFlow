import { execSync } from 'node:child_process';
import path from 'node:path';
import pg from 'pg';
import { testDatabaseUrl } from './test-database.js';

/** Recreates the test database and applies all migrations, once per run. */
export default async function setup(): Promise<void> {
  const url = new URL(testDatabaseUrl());
  const dbName = url.pathname.replace(/^\//, '');
  if (!/^[a-zA-Z0-9_]+_test$/.test(dbName)) {
    throw new Error(
      `Refusing to recreate "${dbName}": the test database name must end in _test.`,
    );
  }

  const admin = new URL(url);
  admin.pathname = '/postgres';
  admin.search = '';
  const client = new pg.Client({ connectionString: admin.toString() });
  await client.connect();
  try {
    await client.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
    await client.query(`CREATE DATABASE "${dbName}"`);
  } finally {
    await client.end();
  }

  execSync('npx prisma migrate deploy', {
    cwd: path.resolve(import.meta.dirname, '../..'),
    env: { ...process.env, DATABASE_URL: url.toString() },
    stdio: 'pipe',
  });
}
