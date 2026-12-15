// One-command local setup for InteFlow, without Docker.
//
//   npm install
//   npm run setup
//
// Safe to run again at any time: it keeps an existing .env, only creates
// what is missing and never deletes data.

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  ask,
  askSecret,
  bold,
  buildDatabaseUrl,
  closePrompts,
  confirm,
  envPath,
  examplePath,
  fail,
  info,
  ok,
  parseDatabaseUrl,
  parseEnv,
  root,
  runNpm,
  setEnvValue,
  step,
  warn,
} from './lib/local.mjs';

const IDENTIFIER = /^[a-z_][a-z0-9_]{0,62}$/;

function checkTools() {
  step('Checking Node.js and npm');
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major < 22 || (major === 22 && minor < 12)) {
    fail(
      `Node.js ${process.versions.node} is too old. Install Node.js 24 LTS from https://nodejs.org`,
    );
    return false;
  }
  ok(`Node.js ${process.versions.node}`);

  const npmVersion = /npm\/(\d+)\.(\d+)/.exec(
    process.env.npm_config_user_agent ?? '',
  );
  if (npmVersion && Number(npmVersion[1]) < 11) {
    fail(`npm ${npmVersion[1]} is too old. Run:  npm install -g npm@11`);
    return false;
  }
  if (npmVersion) ok(`npm ${npmVersion[1]}.${npmVersion[2]}`);

  if (!fs.existsSync(path.join(root, 'node_modules', 'pg'))) {
    fail('Dependencies are not installed yet. Run:  npm install');
    return false;
  }
  ok('Dependencies installed');
  return true;
}

function ensureEnvFile() {
  step('Settings file (.env)');
  if (fs.existsSync(envPath)) {
    ok('.env already exists, keeping your settings');
    return;
  }
  let content = fs.readFileSync(examplePath, 'utf8');
  content = setEnvValue(
    content,
    'JWT_ACCESS_SECRET',
    crypto.randomBytes(48).toString('base64url'),
  );
  fs.writeFileSync(envPath, content, { mode: 0o600 });
  ok('Created .env with a new random sign-in secret');
}

function updateEnv(values) {
  let content = fs.readFileSync(envPath, 'utf8');
  for (const [key, value] of Object.entries(values)) {
    content = setEnvValue(content, key, value);
  }
  fs.writeFileSync(envPath, content);
}

function explainNotRunning(db) {
  fail(`PostgreSQL is not answering on ${db.host}:${db.port}.`);
  info(
    'Install or start PostgreSQL 16 or newer, then run  npm run setup  again:',
  );
  info(
    '  Windows: install from https://www.postgresql.org/download/windows/ ;',
  );
  info(
    '           it starts by itself. Check "postgresql" in the Services app.',
  );
  info(
    '  macOS:   brew install postgresql@17 && brew services start postgresql@17',
  );
  info('           (or the Postgres.app from https://postgresapp.com)');
  info('  Linux:   sudo apt install postgresql   (Ubuntu / Debian)');
  info(
    `If PostgreSQL uses another port, change ${bold(String(db.port))} in DATABASE_URL in .env.`,
  );
  info('Full guide: docs/local-setup.md');
}

/**
 * Creates the InteFlow database user and database with the PostgreSQL
 * superuser (the password chosen when PostgreSQL was installed). The
 * InteFlow user gets a new random password, saved in .env.
 */
async function createDatabaseWithSuperuser(pg, db) {
  if (!IDENTIFIER.test(db.user) || !IDENTIFIER.test(db.database)) {
    fail(
      'The user and database names in DATABASE_URL must be lowercase letters, digits or _.',
    );
    return null;
  }
  info('InteFlow can create its own database user and database for you.');
  info(
    'This needs the PostgreSQL superuser, the one you set up when installing PostgreSQL.',
  );
  if (!(await confirm('Create them now?'))) return null;

  // Homebrew on macOS names the superuser after the Mac user.
  const defaultSuperuser =
    process.platform === 'darwin' ? os.userInfo().username : 'postgres';
  const adminUser = await ask('Superuser name', defaultSuperuser);
  const adminPassword = await askSecret(
    `Password for "${adminUser}" (input hidden; leave empty if none)`,
  );
  const admin = new pg.Client({
    host: db.host,
    port: db.port,
    user: adminUser,
    password: adminPassword,
    database: 'postgres',
  });
  try {
    await admin.connect();
  } catch (error) {
    fail(`Could not sign in as "${adminUser}": ${error.message}`);
    if (error.code === '28P01') {
      info('Check the password you chose when installing PostgreSQL.');
    }
    return null;
  }

  const password = crypto.randomBytes(24).toString('base64url');
  try {
    const role = await admin.query(
      'SELECT 1 FROM pg_roles WHERE rolname = $1',
      [db.user],
    );
    // Identifiers are checked against IDENTIFIER above and the password is
    // base64url, so both are safe to place in the statement.
    if (role.rowCount) {
      await admin.query(
        `ALTER ROLE ${db.user} WITH LOGIN CREATEDB PASSWORD '${password}'`,
      );
      ok(`Database user "${db.user}" existed: set a new password`);
    } else {
      await admin.query(
        `CREATE ROLE ${db.user} WITH LOGIN CREATEDB PASSWORD '${password}'`,
      );
      ok(`Created database user "${db.user}"`);
    }
    const database = await admin.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [db.database],
    );
    if (database.rowCount) {
      ok(`Database "${db.database}" already exists (kept as it is)`);
    } else {
      await admin.query(`CREATE DATABASE ${db.database} OWNER ${db.user}`);
      ok(`Created database "${db.database}"`);
    }
  } catch (error) {
    fail(`Could not create the database: ${error.message}`);
    return null;
  } finally {
    await admin.end();
  }

  const url = buildDatabaseUrl({ ...db, password });
  updateEnv({ DATABASE_URL: url, POSTGRES_PASSWORD: password });
  ok('Saved the new database password in .env');
  return url;
}

async function ensureDatabase(pg) {
  step('Database (PostgreSQL)');
  let url = parseEnv(fs.readFileSync(envPath, 'utf8')).DATABASE_URL;
  if (!url) {
    fail('DATABASE_URL is missing from .env. Copy it from .env.example.');
    return false;
  }

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const db = parseDatabaseUrl(url);
    const client = new pg.Client({ connectionString: db.libpqUrl });
    try {
      await client.connect();
      const { rows } = await client.query('SHOW server_version');
      await client.end();
      ok(
        `Connected to "${db.database}" on ${db.host}:${db.port} (PostgreSQL ${rows[0].server_version})`,
      );
      return true;
    } catch (error) {
      await client.end().catch(() => {});
      if (error.code === 'ECONNREFUSED' || error.code === 'ENOTFOUND') {
        explainNotRunning(db);
        return false;
      }
      // 28P01 wrong password, 28000 no such user, 3D000 no such database.
      if (attempt === 0 && ['28P01', '28000', '3D000'].includes(error.code)) {
        warn(`Could not open the InteFlow database: ${error.message}`);
        url = await createDatabaseWithSuperuser(pg, db);
        if (url) continue;
      } else {
        fail(`Could not open the database: ${error.message}`);
      }
      info(
        'You can also create the user and database yourself: see docs/local-setup.md.',
      );
      return false;
    }
  }
  return false;
}

async function migrate() {
  step('Creating and updating the database tables');
  const code = await runNpm(['run', 'db:deploy']);
  if (code !== 0) {
    fail('The database update failed. The messages above say why.');
    return false;
  }
  ok('Database tables are up to date');
  return true;
}

async function ensureAdmin(pg) {
  step('Admin account');
  const env = parseEnv(fs.readFileSync(envPath, 'utf8'));
  const client = new pg.Client({
    connectionString: parseDatabaseUrl(env.DATABASE_URL).libpqUrl,
  });
  await client.connect();
  const { rows } = await client.query(
    "SELECT email FROM users WHERE role = 'ADMIN' AND is_active LIMIT 1",
  );
  await client.end();
  if (rows.length) {
    ok(`Admin account exists (${rows[0].email})`);
    return true;
  }

  info('InteFlow has exactly one Admin. Create it now.');
  let email = '';
  while (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    email = await ask('Admin email');
  }
  let name = '';
  while (!name) name = await ask('Admin full name');
  closePrompts();
  const code = await runNpm([
    'run',
    'admin:create',
    '--',
    '--email',
    email,
    '--name',
    name,
  ]);
  if (code !== 0) return false;
  return true;
}

async function main() {
  console.log(bold('\nInteFlow local setup'));
  if (!checkTools()) return 1;
  ensureEnvFile();

  const { default: pg } = await import('pg');
  if (!(await ensureDatabase(pg))) return 1;
  if (!(await migrate())) return 1;
  if (!(await ensureAdmin(pg))) return 1;

  console.log(`\n${bold('Setup complete.')} Start InteFlow with:\n`);
  console.log(
    `    ${bold('npm run dev')}      while developing (reloads on code changes)`,
  );
  console.log(
    `    ${bold('npm run local')}    for everyday use (faster; builds first)\n`,
  );
  console.log('Then open http://localhost:3000 and sign in.\n');
  return 0;
}

let exitCode = 1;
try {
  exitCode = await main();
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
} finally {
  closePrompts();
}
process.exitCode = exitCode;
