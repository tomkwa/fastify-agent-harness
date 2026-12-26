import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// A synthetic extra module, added by the create-module steps to an isolated copy, so this guard
// needs no third example in the repository and names none of the shipped ones.
const root = resolve(import.meta.dirname, '../..');
const dir = mkdtempSync(join(tmpdir(), 'synthetic module '));
const raw = (f) => readFileSync(join(dir, f), 'utf8');
const put = (f, body) => {
  mkdirSync(dirname(join(dir, f)), { recursive: true });
  writeFileSync(join(dir, f), body);
};
const edit = (f, change) => {
  const before = raw(f);
  const after = change(before);
  assert.notEqual(after, before, 'Update the synthetic step for ' + f);
  put(f, after);
};
const load = (f) => import(pathToFileURL(join(dir, f)).href);
const env = { ...process.env, NO_COLOR: '1' };
for (const key of Object.keys(env).filter((k) => k.startsWith('GIT_') || k === 'FORCE_COLOR' || k === 'NODE_TEST_CONTEXT')) {
  delete env[key];
}
function exec(args, ok = true) {
  const result = spawnSync(process.execPath, args, { cwd: dir, env, encoding: 'utf8', timeout: 120_000 });
  assert.ifError(result.error);
  const output = result.stdout + result.stderr;
  assert.equal(result.status === 0, ok, args.join(' ') + '\n' + output);
  return output;
}
const policy = (ok = true) => exec(['tools/architecture/check.ts'], ok);
const workspaces = (base) => [...readdirSync(join(base, 'packages')).map((name) => 'packages/' + name), 'apps/api'];
const notes = {
  name: 'notes',
  registry: { dependsOn: [], schema: 'notes', exports: ['Notes', 'createNotes'] },
  roles: [
    'CREATE ROLE notes_owner NOLOGIN;',
    'CREATE ROLE notes_app LOGIN;',
    'CREATE SCHEMA notes AUTHORIZATION notes_owner;',
    'REVOKE ALL ON SCHEMA notes FROM PUBLIC;',
    'GRANT USAGE ON SCHEMA notes TO notes_app;',
    'ALTER ROLE notes_app SET search_path = pg_catalog, notes;',
    'ALTER DEFAULT PRIVILEGES FOR ROLE notes_owner IN SCHEMA notes GRANT SELECT, INSERT ON TABLES TO notes_app;',
    'ALTER DEFAULT PRIVILEGES FOR ROLE notes_owner IN SCHEMA notes GRANT USAGE, SELECT ON SEQUENCES TO notes_app;',
    'ALTER DEFAULT PRIVILEGES FOR ROLE notes_owner REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;',
  ].join('\n'),
  migration: 'BEGIN;\nSET LOCAL ROLE notes_owner;\nCREATE TABLE notes.notes (id text PRIMARY KEY);\n  create table notes.tags (id text PRIMARY KEY);\n' +
    "SELECT documents.is_module('notes');\nSELECT documents.is_document('notes.notes');\nSELECT documents.is_no_document('notes.tags', 'Filled by hand');\nCOMMIT;\n",
};

// Each block is one step of .agents/skills/create-module/SKILL.md, in that order.
before(() => {
  cpSync(root, dir, {
    recursive: true,
    filter: (file) => !/(^|\/)(node_modules|dist|\.git|reports|graphify-out|\.features|\.stryker-tmp)$/.test(file),
  });
  symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'), 'dir');
  // 1. Register the module.
  edit('tools/architecture/modules.json', (s) => {
    const registry = JSON.parse(s);
    registry.modules[notes.name] = notes.registry;
    return JSON.stringify(registry, null, 2) + '\n';
  });
  // 2. Package, public entry, one operation and the root project reference.
  put('packages/notes/package.json', JSON.stringify({
    name: '@app/notes',
    private: true,
    type: 'module',
    version: '0.0.1',
    exports: { '.': { 'harness-source': './src/index.ts', types: './dist/index.d.ts', import: './dist/index.js' } },
    dependencies: { '@app/documents': 'workspace:*' },
    devDependencies: { '@types/node': '24.19.5' },
  }, null, 2) + '\n');
  put('packages/notes/tsconfig.json', JSON.stringify({
    extends: '../../tsconfig.base.json',
    compilerOptions: { rootDir: './src', outDir: './dist', tsBuildInfoFile: './dist/.tsbuildinfo' },
    include: ['src/**/*.ts'],
    references: [{ path: '../documents' }],
  }, null, 2) + '\n');
  put('packages/notes/src/index.ts',
    "export type { Notes } from './contracts/Notes.js';\nexport { createNotes } from './infrastructure/createNotes.js';\n");
  put('packages/notes/src/contracts/Notes.ts',
    'export interface Notes {\n  count(this: void, text: string): number;\n  close(): Promise<void>;\n}\n');
  put('packages/notes/src/operations/count/execute.ts',
    "export function countWords(text: string): number {\n  return text.split(' ').filter(Boolean).length;\n}\n");
  put('packages/notes/src/infrastructure/createNotes.ts', [
    "import { openDocuments } from '@app/documents';",
    "import type { Options } from '@app/documents';",
    "import type { Notes } from '../contracts/Notes.js';",
    "import { countWords } from '../operations/count/execute.js';",
    '',
    'export function createNotes(connectionString: string, options: Options): Notes {',
    "  const documents = openDocuments(connectionString, 'notes', {}, options);",
    '  return { count: (text) => countWords(text), close: () => documents.close() };',
    '}',
    '',
  ].join('\n'));
  // 6. Unit tests. The route variant of this step is covered by the HTTP scenario tests.
  put('packages/notes/tests/count.test.ts', [
    "import { expect, it } from 'vitest';",
    "import { countWords } from '../src/operations/count/execute.js';",
    '',
    "it('counts words separated by spaces', () => {",
    "  expect(countWords(' two  words ')).toBe(2);",
    '});',
    '',
  ].join('\n'));
  edit('tsconfig.json', (s) => s.replace('"references": [', '"references": [\n    { "path": "./packages/notes" },'));
  // 3. Database roles, schema and grants, also for the Docker Compose bootstrap.
  edit('db/00-roles.sql', (s) => s.replace(/\nCOMMIT;\s*$/, '\n' + notes.roles + '\nCOMMIT;\n'));
  edit('db/01-documents.sql', (s) => s.replace('GRANT USAGE', 'GRANT USAGE ON SCHEMA documents TO notes_owner;\nGRANT USAGE'));
  edit('db/compose-init.sql', (s) =>
    s.replace(/\n\\i /, "\n\\getenv notes_password NOTES_PASSWORD\nALTER ROLE notes_app PASSWORD :'notes_password';\n\\i ") +
    '\\i /opt/starter-db/migrations/notes/001-notes.sql\n');
  edit('compose.yaml', (s) => s.replace(/^(\s+)POSTGRES_PASSWORD:.*$/m, (line, indent) =>
    line + '\n' + indent + 'NOTES_PASSWORD: ${NOTES_PASSWORD:?Set a local notes password}'));
  // 4. The first migration creates the module's table in its own schema.
  put('db/migrations/notes/001-notes.sql', notes.migration);
  // 5. Compose the module in apps/api and pass its own database URL.
  edit('apps/api/package.json', (s) => s.replace('"dependencies": {', '"dependencies": {\n    "@app/notes": "workspace:*",'));
  edit('apps/api/tsconfig.json', (s) => s.replace('"references": [', '"references": [\n    { "path": "../../packages/notes" },'));
  edit('apps/api/src/app.ts', (s) => "import { createNotes } from '@app/notes';\n" + s
    .replace(/urls: \{ ([^}]*) \}/, 'urls: { $1; notes: string }')
    .replace("api.addHook('onClose'", "const notes = createNotes(urls.notes, options);\n  api.addHook('onClose'")
    .replace('await billing.close();', 'await billing.close();\n    await notes.close();'));
  for (const file of ['apps/api/src/server.ts', 'apps/api/src/demo.ts']) {
    edit(file, (s) => s.replace('const { ', 'const { NOTES_DATABASE_URL, ')
      .replace('if (!', 'if (!NOTES_DATABASE_URL || !')
      .replace('buildApi({ ', 'buildApi({ notes: NOTES_DATABASE_URL, '));
  }
  // 7. What pnpm install links: workspaces to each other, packages to an installed copy.
  for (const workspace of workspaces(dir)) {
    const manifest = JSON.parse(raw(workspace + '/package.json'));
    for (const name of Object.keys({ ...manifest.dependencies, ...manifest.devDependencies })) {
      const installed = workspaces(root).map((w) => join(root, w, 'node_modules', name)).find((p) => existsSync(p));
      const link = join(dir, workspace, 'node_modules', name);
      mkdirSync(dirname(link), { recursive: true });
      symlinkSync(name.startsWith('@app/') ? join(dir, 'packages', name.slice(5)) : installed, link, 'dir');
    }
  }
  put('tsconfig.tests.json', raw('tsconfig.tests.json').replace('./node_modules/.cache/', './'));
  exec(['--run', 'build']);
});
after(() => rmSync(dir, { recursive: true, force: true }));

void test('every tool derives the synthetic module from the registry', async () => {
  assert.match(policy(), /Policy OK: .*notes/);
  const { readModules } = await load('tools/architecture/modules.ts');
  const found = readModules(dir).find((module) => module.name === 'notes');
  assert.deepEqual(
    [found.login, found.owner, found.schema, found.migrations, found.entry, found.env],
    ['notes_app', 'notes_owner', 'notes', 'db/migrations/notes', 'packages/notes/src/index.ts', 'NOTES_DATABASE_URL'],
  );
  assert.match(exec(['--run', 'test', '--', '--reporter=verbose']), /packages\/notes\/tests\/count\.test\.ts > counts words/);
  // Route verification builds the app with one URL per registered module.
  const urls = exec(['--input-type=module', '-e', [
    "import { observed } from './tools/routes/verify.mjs';",
    'let seen;',
    'await observed((urls) => { seen = urls; return { ready: async () => {}, close: async () => {} }; });',
    'process.stdout.write(Object.keys(seen).sort().join(","));',
  ].join('\n')]);
  assert.deepEqual(urls.split(','), readModules(dir).map(({ name }) => name).sort());
  const { inputs } = await load('tools/graph/snapshot.ts');
  assert.ok(inputs().sources.has('packages/notes/tests/count.test.ts'));
  assert.ok(inputs().sources.has('packages/notes/src/index.ts'));
  const { brief } = await load('tools/factory/brief.ts');
  assert.match(brief('notes', 'count'), /packages\/notes\/src\/operations\/count\/execute\.ts \+ packages\/notes\/tests\/count\.test\.ts/);
});

void test('the database test provisions the synthetic login and probes every pair', () => {
  const output = exec(['tools/db/test.mjs']);
  const modules = JSON.parse(raw('tools/architecture/modules.json')).modules;
  const names = Object.keys(modules);
  for (const login of names) {
    for (const peer of names.filter((name) => name !== login)) {
      assert.match(output, new RegExp(`PASS 42501  ${login}_app · foreign SELECT ${peer}\\.`));
      assert.match(output, new RegExp(`PASS 42501  ${login}_app · switch module ${peer}\\n`));
    }
  }
  // Each login: 7 denials per foreign table, 1 per foreign module, 2 per own table and 3 for its own role and DDL.
  // PostgreSQL reports the tables, however a migration spells them. Both known ones show that none is skipped.
  const tables = names.map((name) => output.match(new RegExp(`^PASS read    ${name}_app → `, 'gm')).length);
  assert.match(output, /PASS read {4}notes_app → notes\.notes\n[^]*PASS read {4}notes_app → notes\.tags\n/);
  const total = tables.reduce((sum, count) => sum + count, 0);
  const expected = tables.reduce((sum, own) => sum + 7 * (total - own) + (names.length - 1) + 2 * own + 3, 0);
  assert.match(output, new RegExp(`PASS DB      ${expected} forbidden operations rejected .* for ${names.length} logins`));
});

// Remove one piece, expect a failure that names the module and the gap, then restore the copy.
function broken(label, change, expected) {
  void test('half-connected module fails by name: ' + label, () => {
    const restore = change();
    try {
      assert.match(policy(false), expected);
    } finally {
      restore();
    }
  });
}
const without = (file, change) => () => {
  const original = raw(file);
  put(file, change(original));
  return () => put(file, original);
};
const moved = (path) => () => {
  renameSync(join(dir, path), join(dir, path + '.off'));
  return () => renameSync(join(dir, path + '.off'), join(dir, path));
};
const roleLines = (s) => s.split('\n').filter((line) => !/\bnotes_|SCHEMA notes\b/.test(line)).join('\n');
broken('no database role', without('db/00-roles.sql', roleLines),
  /\[ARCH-014\] db\/00-roles\.sql — Module notes is not fully connected: missing CREATE ROLE notes_owner NOLOGIN; CREATE ROLE notes_app LOGIN/);
broken('no right to declare documents', without('db/01-documents.sql', (s) => s.replace(/GRANT USAGE [^;]* notes_owner;\n/, '')),
  /\[ARCH-014\] db\/01-documents\.sql — Module notes is not fully connected: missing GRANT USAGE ON SCHEMA documents TO notes_owner/);
broken('no package for a registered module', moved('packages/notes'),
  /\[ARCH-008\] tools\/architecture\/modules\.json — Module notes is registered but has no package in packages\/notes\./);
broken('no root project reference', without('tsconfig.json', (s) => s.replace('\n    { "path": "./packages/notes" },', '')),
  /\[ARCH-014\] tsconfig\.json — Module notes is not fully connected: no project reference to \.\/packages\/notes\./);
broken('no password in the Compose bootstrap', without('compose.yaml', (s) => s.replace(/\n\s+NOTES_PASSWORD:[^\n]*/, '')),
  /\[ARCH-014\] compose\.yaml — Module notes is not fully connected: missing NOTES_PASSWORD\./);
broken('no migration directory', moved('db/migrations/notes'),
  /\[DB-002\] db\/migrations\/notes — Module notes has no migration directory\./);
broken('a package that is not registered', without('tools/architecture/modules.json', (s) => {
  const registry = JSON.parse(s);
  delete registry.modules.notes;
  return JSON.stringify(registry);
}), /\[ARCH-008\] packages\/notes — Module notes has a package but no entry in tools\/architecture\/modules\.json\./);
broken('roles and a migration directory without a package', () => {
  const unregister = without('tools/architecture/modules.json', (s) => {
    const registry = JSON.parse(s);
    delete registry.modules.notes;
    return JSON.stringify(registry);
  })();
  const unpack = moved('packages/notes')();
  return () => {
    unpack();
    unregister();
  };
}, /(?=[\s\S]*\[ARCH-014\] db\/00-roles\.sql — Role notes_owner belongs to no registered module\.)(?=[\s\S]*\[DB-002\] db\/migrations\/notes — Migration directory notes has no registered module\.)/);
broken('a route outside the contract', () => {
  put('apps/api/src/routes/notes/count.route.ts', "import type { FastifyInstance } from 'fastify';\nexport function registerNotesCount(api: FastifyInstance) {\n  api.post('/notes', {}, async () => ({}));\n}\n");
  return () => rmSync(join(dir, 'apps/api/src/routes/notes'), { recursive: true });
}, /\[ARCH-014\] apps\/api\/src\/routes\/notes — Module notes is not fully connected: route notes\.count is not in the contract tools\/routes\/public\.json/);
broken('a table the permission test would not probe', without('db/migrations/notes/001-notes.sql', (s) =>
  s.replace('CREATE TABLE notes.notes', 'CREATE TABLE public.notes')),
  /Module notes is not fully connected: table public\.notes is outside schema notes, so pnpm test:db would not probe it/);
for (const kind of ['document', 'no_document']) {
  broken('a table that is neither a document, nor a part, nor a named exception: is_' + kind, without('db/migrations/notes/001-notes.sql', (s) =>
    s.replace(new RegExp(`SELECT documents\\.is_${kind}\\(.*\n`), '')),
    /Module notes is not fully connected: table notes\.\w+ is not declared, so a save could change it unseen/);
}
broken('no table at all', without('db/migrations/notes/001-notes.sql', (s) => s.replaceAll(/CREATE TABLE[^;]*;/gi, '')),
  /Module notes is not fully connected: no CREATE TABLE notes\.<table>, so pnpm test:db has nothing to probe/);
broken('not wired by the application', without('apps/api/src/app.ts', (s) =>
  s.replace('const notes = createNotes(urls.notes, options);', '// const notes = createNotes(urls.notes, options);')),
  /\[ARCH-014\] apps\/api\/src\/app\.ts — Module notes is not fully connected: apps\/api does not call its create<Name> factory/);
broken('no database URL for the server', without('apps/api/src/server.ts', (s) => s.replaceAll('NOTES_DATABASE_URL', 'NOTES_URL')),
  /\[ARCH-014\] apps\/api\/src\/server\.ts — Module notes is not fully connected: it does not read NOTES_DATABASE_URL/);
broken('no tests', moved('packages/notes/tests'),
  /\[ARCH-014\] packages\/notes — Module notes is not fully connected: no tests\./);

void test('the longest module name keeps both database roles within the 63 bytes PostgreSQL stores', async () => {
  const { modulePaths, validName } = await load('tools/architecture/modules.ts');
  assert.ok(validName('m'.repeat(57)));
  assert.equal(validName('m'.repeat(58)), false);
  assert.equal(modulePaths('m'.repeat(57)).owner.length, 63);
});

void test('a module without unit tests still gets a brief and a graph inventory', async () => {
  const restore = moved('packages/notes/tests')();
  try {
    const { brief } = await load('tools/factory/brief.ts');
    assert.match(brief('notes', 'count'), /none yet in packages\/notes\/tests/);
    const { inputs } = await load('tools/graph/snapshot.ts');
    assert.ok(inputs().sources.has('packages/notes/src/index.ts'));
  } finally {
    restore();
  }
});

void test('a module whose workspace link is missing fails the import graph by name', () => {
  const restore = moved('apps/api/node_modules/@app/notes')();
  try {
    assert.match(exec(['--run', 'check:graph'], false), /ARCH-004-unresolved: apps\/api\/src\/app\.ts → @app\/notes/);
  } finally {
    restore();
  }
});
