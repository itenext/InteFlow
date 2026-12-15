// Helpers shared by the local setup and backup scripts.
// Plain Node.js (no dependencies) so they run on Windows, macOS and Linux.

import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

export const root = path.resolve(import.meta.dirname, '../..');
export const envPath = path.join(root, '.env');
export const examplePath = path.join(root, '.env.example');

const useColour = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code) => (text) =>
  useColour ? `\u001b[${code}m${text}\u001b[0m` : text;
export const bold = paint('1');
export const green = paint('32');
export const yellow = paint('33');
export const red = paint('31');
export const dim = paint('2');

export const step = (text) => console.log(`\n${bold('▸ ' + text)}`);
export const ok = (text) => console.log(`  ${green('✓')} ${text}`);
export const warn = (text) => console.log(`  ${yellow('!')} ${text}`);
export const fail = (text) => console.error(`  ${red('✗')} ${text}`);
export const info = (text) => console.log(`    ${text}`);

/** Reads KEY=value lines (no expansion, no quotes needed in our .env). */
export function parseEnv(content) {
  const values = {};
  for (const line of content.split(/\r?\n/)) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (!match) continue;
    let value = match[2];
    if (/^(['"]).*\1$/.test(value)) value = value.slice(1, -1);
    values[match[1]] = value;
  }
  return values;
}

/** Replaces KEY=... in .env text, or appends the line if it is missing. */
export function setEnvValue(content, key, value) {
  const pattern = new RegExp(`^${key}=.*$`, 'm');
  const line = `${key}=${value}`;
  return pattern.test(content)
    ? content.replace(pattern, () => line)
    : `${content.replace(/\s*$/, '')}\n${line}\n`;
}

export function readEnvFile() {
  if (!fs.existsSync(envPath)) return null;
  return parseEnv(fs.readFileSync(envPath, 'utf8'));
}

/**
 * Splits DATABASE_URL into its parts. `schema=` is Prisma's own
 * parameter: PostgreSQL tools (pg_dump, psql) do not accept it.
 */
export function parseDatabaseUrl(url) {
  const parsed = new URL(url);
  const params = new URLSearchParams(parsed.search);
  params.delete('schema');
  const query = params.toString();
  return {
    host: parsed.hostname || 'localhost',
    port: Number(parsed.port || 5432),
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database: decodeURIComponent(parsed.pathname.replace(/^\//, '')),
    /** The URL without Prisma-only parameters, for libpq tools. */
    libpqUrl: `${parsed.protocol}//${parsed.username}${
      parsed.password ? `:${parsed.password}` : ''
    }@${parsed.host}${parsed.pathname}${query ? `?${query}` : ''}`,
  };
}

export function buildDatabaseUrl({ user, password, host, port, database }) {
  return `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(
    password,
  )}@${host}:${port}/${encodeURIComponent(database)}?schema=public`;
}

// One line reader for the whole run. Lines are queued, so answers piped
// in (for example from a file) are not lost between questions.
let rl;
let muted = false;
const queued = [];
const waiting = [];
let closed = false;

function lineReader() {
  if (rl) return rl;
  closed = false;
  rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: Boolean(process.stdin.isTTY),
  });
  const write = rl._writeToOutput?.bind(rl);
  if (write) {
    // While a password is typed, echo nothing (the newline still shows).
    rl._writeToOutput = (text) => {
      if (!muted || /^\r?\n$/.test(text)) write(text);
    };
  }
  rl.on('line', (line) => {
    const next = waiting.shift();
    if (next) next(line);
    else queued.push(line);
  });
  rl.on('close', () => {
    closed = true;
    while (waiting.length) waiting.shift()('');
  });
  return rl;
}

function nextLine() {
  lineReader();
  if (queued.length) return Promise.resolve(queued.shift());
  if (closed) return Promise.resolve('');
  return new Promise((resolve) => waiting.push(resolve));
}

export function closePrompts() {
  rl?.close();
  rl = undefined;
}

/** Asks a question; an empty answer returns `fallback`. */
export async function ask(question, fallback = '') {
  const hint = fallback ? dim(` [${fallback}]`) : '';
  lineReader();
  process.stdout.write(`  ${question}${hint}: `);
  const answer = (await nextLine()).trim();
  if (!process.stdin.isTTY) process.stdout.write('\n');
  return answer || fallback;
}

/** Asks for a password without showing what is typed. */
export async function askSecret(question) {
  lineReader();
  process.stdout.write(`  ${question}: `);
  muted = true;
  try {
    return await nextLine();
  } finally {
    muted = false;
    if (!process.stdin.isTTY) process.stdout.write('\n');
  }
}

export async function confirm(question, fallback = true) {
  const answer = (
    await ask(`${question} (${fallback ? 'Y/n' : 'y/N'})`)
  ).toLowerCase();
  if (!answer) return fallback;
  return answer === 'y' || answer === 'yes';
}

/**
 * Runs an npm script with the same npm that started this script, without
 * a shell, so arguments with spaces are passed through safely.
 */
export function runNpm(args) {
  const npmCli = process.env.npm_execpath;
  const [command, commandArgs, options] = npmCli
    ? [process.execPath, [npmCli, ...args], {}]
    : ['npm', args, { shell: process.platform === 'win32' }];
  return new Promise((resolve) => {
    const child = spawn(command, commandArgs, {
      cwd: root,
      stdio: 'inherit',
      ...options,
    });
    child.on('exit', (code) => resolve(code ?? 1));
    child.on('error', () => resolve(1));
  });
}

/**
 * Finds a PostgreSQL command-line tool (pg_dump, pg_restore, psql).
 * Order: PG_BIN in .env or the environment, then PATH, then the usual
 * install folders on Windows, macOS and Linux (newest version first).
 */
export function findPgTool(name, env = {}) {
  const exe = process.platform === 'win32' ? `${name}.exe` : name;
  const pgBin = env.PG_BIN || process.env.PG_BIN;
  const candidates = [];
  if (pgBin) candidates.push(path.join(pgBin, exe));

  const probe = spawnSync(exe, ['--version'], { encoding: 'utf8' });
  if (!pgBin && probe.status === 0) return exe;

  const versioned = (parent, suffix) => {
    try {
      return fs
        .readdirSync(parent)
        .filter((entry) => /^\d+(\.\d+)?$/.test(entry))
        .sort((a, b) => Number(b) - Number(a))
        .map((version) => path.join(parent, version, suffix, exe));
    } catch {
      return [];
    }
  };

  if (process.platform === 'win32') {
    for (const base of [
      process.env.ProgramFiles,
      process.env['ProgramFiles(x86)'],
    ]) {
      if (base)
        candidates.push(...versioned(path.join(base, 'PostgreSQL'), 'bin'));
    }
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/Postgres.app/Contents/Versions/latest/bin/' + exe,
    );
    for (const brew of ['/opt/homebrew/opt', '/usr/local/opt']) {
      for (const version of ['18', '17', '16']) {
        candidates.push(path.join(brew, `postgresql@${version}`, 'bin', exe));
      }
      candidates.push(path.join(brew, 'libpq', 'bin', exe));
    }
  } else {
    candidates.push(...versioned('/usr/lib/postgresql', 'bin'));
  }

  return candidates.find((candidate) => fs.existsSync(candidate)) ?? null;
}

/** A timestamp safe for file names on every system: 2026-12-15_0846. */
export function fileStamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate(),
  )}_${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}
