// Backs up the InteFlow database (and uploaded files, with local storage).
//
//   npm run db:backup
//
// Writes backups/inteflow_<date>_<time>.dump (pg_dump custom format) and,
// when STORAGE_DRIVER=local, a copy of the files folder next to it.
// Restore with:  npm run db:restore -- backups/<file>.dump

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  bold,
  fail,
  fileStamp,
  findPgTool,
  info,
  ok,
  parseDatabaseUrl,
  readEnvFile,
  root,
} from './lib/local.mjs';

function main() {
  const env = { ...readEnvFile(), ...process.env };
  if (!env.DATABASE_URL) {
    fail('DATABASE_URL is not set. Run  npm run setup  first.');
    return 1;
  }
  const pgDump = findPgTool('pg_dump', env);
  if (!pgDump) {
    fail('pg_dump was not found. It is installed with PostgreSQL.');
    info(
      "Add PostgreSQL's bin folder to PATH, or set PG_BIN in .env, for example:",
    );
    info('  PG_BIN=C:\\Program Files\\PostgreSQL\\17\\bin');
    return 1;
  }

  const db = parseDatabaseUrl(env.DATABASE_URL);
  const dir = path.resolve(root, env.BACKUP_DIR || 'backups');
  fs.mkdirSync(dir, { recursive: true });
  const base = `inteflow_${fileStamp()}`;
  const dumpFile = path.join(dir, `${base}.dump`);

  console.log(
    bold(`Backing up database "${db.database}" on ${db.host}:${db.port}`),
  );
  const result = spawnSync(
    pgDump,
    [
      '--format=custom',
      '--no-owner',
      '--no-privileges',
      `--host=${db.host}`,
      `--port=${db.port}`,
      `--username=${db.user}`,
      `--file=${dumpFile}`,
      db.database,
    ],
    { stdio: 'inherit', env: { ...process.env, PGPASSWORD: db.password } },
  );
  if (result.status !== 0) {
    fs.rmSync(dumpFile, { force: true });
    fail('pg_dump failed. The message above says why.');
    info('"server version mismatch" means pg_dump is older than the server:');
    info('point PG_BIN in .env at the bin folder of the newest PostgreSQL.');
    return 1;
  }
  const size = (fs.statSync(dumpFile).size / 1024).toFixed(0);
  ok(`Database saved: ${path.relative(root, dumpFile)} (${size} KB)`);

  if ((env.STORAGE_DRIVER ?? 'local') === 'local') {
    const storage = path.resolve(root, env.STORAGE_LOCAL_DIR || '.storage');
    if (fs.existsSync(storage)) {
      const filesDir = path.join(dir, `${base}_files`);
      fs.cpSync(storage, filesDir, { recursive: true });
      ok(`Uploaded files saved: ${path.relative(root, filesDir)}`);
    } else {
      ok('No uploaded files yet');
    }
  }
  info('Copy the backups folder to another drive or cloud folder regularly.');
  return 0;
}

process.exitCode = main();
