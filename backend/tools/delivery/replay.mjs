// Offline replay. Real tests, simulated reviews and two simulated decisions in a disposable repository.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const sources = join(root, 'examples/order-discounts');
const id = 'order-discounts';
const feature = '.features/' + id + '/';
const read = (file) => readFileSync(join(sources, file), 'utf8');
const rounds = JSON.parse(read('rounds.json'));
const cwd = mkdtempSync(join(tmpdir(), 'factory playback '));
const options = {
  cwd,
  env: {
    PATH: process.env.PATH,
    HOME: join(cwd, '.git'),
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_ALLOW_PROTOCOL: 'file',
  },
  encoding: 'utf8',
  stdio: 'pipe',
  timeout: 180_000,
  maxBuffer: 8 * 1024 * 1024,
};
const git = (...args) => execFileSync('git', args, options);
const invoke = (args, input = '') =>
  execFileSync(process.execPath, [join(import.meta.dirname, 'cli.mjs'), ...args], { ...options, input });
const cli = (args, input) => JSON.parse(invoke(args, input));
const put = (name, source = 'reviewed/' + name) => writeFileSync(join(cwd, feature + name), read(source));
const log = (...parts) => process.stdout.write(parts.join(' · ') + '\n');

function run(stage, action) {
  const task = cli(['run', id]);
  assert.equal(task.stage, stage);
  assert.equal(task.action, action);
  return task;
}

// Keep caches, build output and @app package resolution in the fixture. Reuse only installed dependencies.
function link(path, target) {
  const destination = join(cwd, path);
  assert.ok(existsSync(target), 'Brakuje ' + path + '. Uruchom pnpm install --frozen-lockfile.');
  mkdirSync(dirname(destination), { recursive: true });
  symlinkSync(realpathSync(target), destination, 'junction');
}

function prepare() {
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'demo@example.invalid');
  git('config', 'user.name', 'Factory demo');
  git('apply', '--index', join(sources, 'before.patch'));
  for (const path of [
    '.gitignore',
    'tsconfig.base.json',
    'tsconfig.tests.json',
    'tools/tsconfig.json',
    'packages/orders/src/index.ts',
    'db/00-roles.sql',
    'db/migrations/billing/001-invoices.sql',
    'db/migrations/orders/001-orders.sql',
  ]) {
    cpSync(join(root, path), join(cwd, path), { recursive: true });
  }
  // The recorded pilot predates operation directories and later modules. Keep its historical files in the fixture.
  for (const [file, body] of Object.entries(JSON.parse(read('legacy.json')))) {
    assert.ok(!file.startsWith('/') && !file.includes('..') && /^[a-zA-Z0-9._/-]+$/.test(file));
    mkdirSync(dirname(join(cwd, file)), { recursive: true });
    writeFileSync(join(cwd, file), body);
  }
  for (const workspace of ['packages/billing', 'packages/orders', 'apps/api']) {
    for (const name of ['package.json', 'tsconfig.json']) {
      if (!existsSync(join(cwd, workspace, name))) {
        cpSync(join(root, workspace, name), join(cwd, workspace, name));
      }
    }
    const pkg = JSON.parse(readFileSync(join(cwd, workspace, 'package.json'), 'utf8'));
    for (const name of Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })) {
      const path = join(workspace, 'node_modules', name);
      link(path, name.startsWith('@app/') ? join(cwd, 'packages', name.slice(5)) : join(root, path));
    }
  }
  for (const name of [
    '.bin',
    '@types',
    '@cloudflare',
    'typescript',
    'zod',
    'oxlint',
    'tsrs',
    'vitest',
    'pg',
    'embedded-postgres',
  ]) {
    const path = join('node_modules', name);
    link(path, join(root, path));
  }
  const scripts = {
    build: 'tsc -b',
    'check:fast': 'node tools/architecture/check.ts && oxlint . --deny-warnings',
    test: 'vitest run',
    'test:http': 'node --test tools/db/http.test.mjs',
    verify: [
      'git diff --cached --check',
      'node --run build',
      'node --run check:fast',
      'node --run test',
      'node tools/db/test.mjs',
      'node --test tools/db/http.test.mjs tools/db/http-negative.test.mjs',
    ].join(' && '),
  };
  writeFileSync(join(cwd, 'package.json'), JSON.stringify({ private: true, type: 'module', scripts }));
  git('add', '.');
  git('commit', '-qm', 'Orders before discounts');
}

const tests = ['packages/orders/tests/placeOrder.test.ts', 'tools/db/http.test.mjs'];
const pricing = [
  'packages/orders/src/application/*',
  'packages/orders/src/contracts/*',
  'packages/orders/src/domain/*',
];
const apply = (mode, paths) =>
  git('apply', '--index', ...paths.map((path) => '--' + mode + '=' + path), join(sources, 'discounts.patch'));

function applyDiscounts() {
  const price = 'charges 101 cents at 50 percent off as 51 cents';
  const retry = 'discount retries require the original inputs after a failed invoice';
  apply('include', pricing);
  invoke(['slice', id, 'T1', 'unit', price]);
  log('GREEN', 'T1', price);
  apply('exclude', [...tests, ...pricing]);
  invoke(['slice', id, 'T2', 'http', retry]);
  log('GREEN', 'T2', retry);
  invoke(['prove', id]);
  log('PASS', 'Sprawdzono TypeScript, reguły architektury, lint, Vitest, role PostgreSQL i HTTP.');
}

function inspectPacket(task) {
  const { payload } = JSON.parse(readFileSync(join(cwd, task.packet), 'utf8'));
  if (task.stage === 'cases') {
    assert.deepEqual(payload.files, tests);
    for (const suite of ['unit', 'http']) {
      const { failed, passed } = payload.red[suite];
      assert.ok(failed > 0 && passed > 0);
      log('RED', suite, 'nieudane próby ' + failed, 'udane próby ' + passed);
    }
  }
  if (['build', 'review', 'pr'].includes(task.stage)) {
    assert.equal(payload.files.length, 15);
    assert.match(payload.diff, /discountedAmount/);
    assert.match(payload.diff, /002-order-discount\.sql/);
    assert.deepEqual(
      payload.slices.map(({ task: name, result }) => [name, result.suite, result.passed]),
      [
        ['T1', 'unit', 1],
        ['T2', 'http', 1],
      ],
    );
    assert.equal(payload.slices.at(-1).tree, payload.proof.tree);
  }
}

try {
  log('DEMO', 'Symulujemy recenzje i dwie zgody w czacie. Testy uruchamiamy lokalnie z PostgreSQL.');
  prepare();
  // The recorded pilot predates Proof rows and proves T1 with a unit test.
  cli(['new', id, 'high', 'legacy']);
  const changes = [];
  const approvals = [];
  for (const answer of rounds) {
    const { stage, verdict } = answer;
    if (stage === 'spec') {
      put('CONTEXT.md');
    }
    if (stage === 'cases') {
      apply('include', tests);
      git('apply', '--index', join(sources, 'replay-tests.patch'));
      invoke(['red', id]);
    }
    if (stage === 'build') {
      applyDiscounts();
    }
    const name = stage.toUpperCase() + '.md';
    put(name, verdict === 'CHANGES' ? stage + '.v1.md' : 'reviewed/' + name);
    const task = run(stage, 'spawn');
    assert.deepEqual(task.open, answer.resolved);
    inspectPacket(task);
    cli(['submit', id, task.ticket, '-'], JSON.stringify(answer));
    log(stage, 'runda ' + task.round, verdict, answer.summary);
    if (verdict === 'CHANGES') {
      const revise = run(stage, 'author');
      assert.deepEqual(revise.findings, answer.findings);
      changes.push(stage);
      for (const finding of answer.findings) {
        log(finding.id, finding.fix);
      }
    } else if (stage === 'spec' || stage === 'plan') {
      const decision = run(stage, 'wait-for-user');
      assert.equal(decision.kind, 'decision');
      cli(['approve', id, decision.ticket]);
      approvals.push(stage);
      log(stage, 'DEMO', 'Symulowana akceptacja w czacie');
    }
  }
  assert.equal(rounds.length, 10);
  assert.deepEqual(changes, ['spec', 'plan']);
  assert.deepEqual(approvals, ['spec', 'plan']);
  run('ready', 'ready');
  git('add', '--', feature);
  const result = cli(['check', id]);
  assert.equal(result.stage, 'ready');
  assert.deepEqual(result.passed, ['idea', 'refine', 'spec', 'plan', 'cases', 'build', 'review', 'pr']);
  log(
    'PASS',
    '8 etapów, 10 symulowanych recenzji, 2 rundy CHANGES, 2 symulowane zgody. Lokalny szkic PR gotowy. Bez publikacji.',
  );
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
