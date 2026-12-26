import { randomBytes } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { once } from 'node:events';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import EmbeddedPostgres from 'embedded-postgres';
import { Client } from 'pg';
import { readModules } from '../architecture/modules.ts';

const root = new URL('../../', import.meta.url);
const host = '127.0.0.1';
const secret = () => randomBytes(24).toString('hex');

async function availablePort() {
  const server = createServer().listen(0, host);
  await once(server, 'listening');
  const port = server.address().port;
  server.close();
  await once(server, 'close');
  return port;
}

const execute = promisify(execFile);
const sql = (name) => readFile(new URL('db/' + name, root), 'utf8');
const late = (file) => /\bdocuments\./.test(file.text);

async function provision(admin, port, beforeMigration) {
  await admin.query(await sql('00-roles.sql'));
  const urls = {};
  const files = [];
  // Every registered module, dependencies first. Only their login roles are provisioned here.
  for (const { name, login, migrations } of readModules(fileURLToPath(root))) {
    const password = secret();
    // Generated hex and validated registry identifiers only. No user-supplied SQL.
    await admin.query(`ALTER ROLE ${login} PASSWORD '${password}'`);
    urls[name] = `postgresql://${login}:${password}@${host}:${port}/postgres`;
    const path = migrations.slice('db/'.length) + '/';
    for (const file of (await readdir(new URL('db/' + path, root))).filter((f) => f.endsWith('.sql')).sort()) {
      files.push({ name: path + file, text: await sql(path + file) });
    }
  }
  // The order in which a database from before documents gets them. A new one may get 01-documents.sql first, as in Compose.
  const documents = { name: '01-documents.sql', text: await sql('01-documents.sql') };
  for (const { name, text } of [...files.filter((file) => !late(file)), documents, ...files.filter(late)]) {
    await beforeMigration?.(admin, name);
    await admin.query(text);
  }
  return urls;
}

export async function demo(urls) {
  // Child has no admin credentials. Ignore any preconfigured app URLs.
  const { stdout } = await execute(process.execPath, ['apps/api/dist/demo.js'], {
    cwd: root,
    encoding: 'utf8',
    timeout: 15_000,
    env: Object.fromEntries(readModules(fileURLToPath(root)).map(({ name, env }) => [env, urls[name]])),
  });
  return JSON.parse(stdout);
}

export async function temporaryDatabase(run, { releaseAdmin = false, beforeMigration } = {}) {
  const port = await availablePort();
  const password = secret();
  const databaseDir = await mkdtemp(join(tmpdir(), 'monolith-pg-'));
  const pg = new EmbeddedPostgres({
    databaseDir,
    persistent: false,
    port,
    user: 'postgres',
    password,
    authMethod: 'scram-sha-256',
    autoRehydrateSymlinks: true,
    postgresFlags: ['-h', host, '-c', 'unix_socket_directories='],
    initdbFlags: ['--encoding=UTF8'],
    onLog: () => {},
  });
  const admin = new Client({ host, port, user: 'postgres', database: 'postgres', password });
  let released = false;
  try {
    await pg.initialise();
    await pg.start();
    await admin.connect();
    const urls = await provision(admin, port, beforeMigration);
    if (releaseAdmin) {
      await admin.end();
      released = true;
      await run({ urls });
    } else {
      await run({ admin, urls });
    }
  } finally {
    if (!released) {
      await admin.end();
    }
    await pg.stop();
    await rm(databaseDir, { recursive: true, force: true });
  }
}
