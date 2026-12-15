// Restores an InteFlow backup made with  npm run db:backup.
//
//   npm run db:restore -- backups/inteflow_2026-12-15_084600.dump
//
// This REPLACES everything in the database named in DATABASE_URL (and the
// uploaded files folder, when the backup has one). It asks you to type the
// database name first. It refuses to run when NODE_ENV=production.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  ask,
  bold,
  closePrompts,
  fail,
  fileStamp,
  findPgTool,
  info,
  ok,
  parseDatabaseUrl,
  readEnvFile,
  red,
  root,
} from './lib/local.mjs';

async function main() {
  const file = process.argv[2];
  if (!file) {
    fail('Name the backup to restore, for example:');
    info('npm run db:restore -- backups/inteflow_2026-12-15_084600.dump');
    return 1;
  }
  const dumpFile = path.resolve(root, file);
  if (!fs.existsSync(dumpFile)) {
    fail(`Backup not found: ${dumpFile}`);
    return 1;
  }

  const env = { ...readEnvFile(), ...process.env };
  if (env.NODE_ENV === 'production') {
    fail('Refusing to restore over a production database from this script.');
    info('Follow the restore procedure in docs/deployment.md instead.');
    return 1;
  }
  if (!env.DATABASE_URL) {
    fail('DATABASE_URL is not set. Run  npm run setup  first.');
    return 1;
  }
  const pgRestore = findPgTool('pg_restore', env);
  if (!pgRestore) {
    fail('pg_restore was not found. It is installed with PostgreSQL.');
    info("Add PostgreSQL's bin folder to PATH, or set PG_BIN in .env.");
    return 1;
  }

  const db = parseDatabaseUrl(env.DATABASE_URL);
  const filesBackup = dumpFile.replace(/\.dump$/, '_files');
  const storage = path.resolve(root, env.STORAGE_LOCAL_DIR || '.storage');
  const restoreFiles =
    (env.STORAGE_DRIVER ?? 'local') === 'local' && fs.existsSync(filesBackup);

  console.log(
    red(bold('\nThis replaces ALL current InteFlow data with the backup.')),
  );
  info(`Backup:   ${path.relative(root, dumpFile)}`);
  info(`Database: "${db.database}" on ${db.host}:${db.port}`);
  if (restoreFiles)
    info(
      `Files:    ${path.relative(root, filesBackup)} -> ${path.relative(root, storage)}`,
    );
  info('Stop InteFlow (Ctrl + C in its window) before you continue.');
  const typed = await ask(
    `Type the database name (${db.database}) to continue`,
  );
  closePrompts();
  if (typed !== db.database) {
    fail('Name did not match. Nothing was changed.');
    return 1;
  }

  const result = spawnSync(
    pgRestore,
    [
      '--clean',
      '--if-exists',
      '--no-owner',
      '--no-privileges',
      '--single-transaction',
      '--exit-on-error',
      `--host=${db.host}`,
      `--port=${db.port}`,
      `--username=${db.user}`,
      `--dbname=${db.database}`,
      dumpFile,
    ],
    { stdio: 'inherit', env: { ...process.env, PGPASSWORD: db.password } },
  );
  if (result.status !== 0) {
    fail('pg_restore failed, so the database was left as it was.');
    return 1;
  }
  ok('Database restored');

  if (restoreFiles) {
    if (fs.existsSync(storage)) {
      const previous = `${storage}.before-restore-${fileStamp()}`;
      fs.renameSync(storage, previous);
      ok(`Current files kept in ${path.relative(root, previous)}`);
    }
    fs.cpSync(filesBackup, storage, { recursive: true });
    ok('Uploaded files restored');
  }
  info('Start InteFlow again and sign in.');
  return 0;
}

try {
  process.exitCode = await main();
} finally {
  closePrompts();
}
