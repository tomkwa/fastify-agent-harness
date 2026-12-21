import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { appendFileSync, readFileSync, symlinkSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { fixture } from './fixture.mjs';

const tool = 'tools/graph/build.mjs';
function run(dir, args, ok = true) {
  const result = spawnSync(process.execPath, [tool, ...args], {
    cwd: dir,
    encoding: 'utf8',
    timeout: 30_000,
  });
  assert.ifError(result.error);
  assert.equal(result.status, ok ? 0 : 1, result.stdout + result.stderr);
  return result.stdout + result.stderr;
}

void test('real graphifyy extraction resolves pnpm facades, excludes secrets and yields a stable traversal', async (t) => {
  const f = await fixture(t);
  f.write('.env', 'SECRET_FIXTURE=value');
  f.write('docs/data.md', 'SECRET_FIXTURE');
  f.write('tools/other.ts', 'function SECRET_FIXTURE(){}');
  f.write('packages/ledger/dist/compiled.js', 'function SECRET_FIXTURE(){}');
  run(f.dir, ['refresh']);
  const path = f.at('graphify-out/graph.json');
  const first = readFileSync(path, 'utf8');
  assert.doesNotMatch(first, /SECRET_FIXTURE|\/tmp\/|\/dist\/|\.env|\.md"/);
  assert.equal(f.snapshot.currentGraph().state, 'local');
  const text = f.impact('ledger', 'post');
  assert.match(text, /validateCredit\.ts/);
  assert.match(text, /@app\/sales/);
  assert.match(f.brief('ledger', 'post'), /postCredit\.test\.ts/);
  assert.match(run(f.dir, ['query', 'validateCredit']), /postCredit/);
  run(f.dir, ['refresh']);
  assert.equal(f.impact('ledger', 'post'), text);
  const old = readFileSync(path, 'utf8');
  symlinkSync(f.at('.env'), f.at('packages/ledger/src/domain/linked.ts'));
  assert.match(run(f.dir, ['refresh'], false), /Linked source/);
  assert.equal(readFileSync(path, 'utf8'), old);
});

async function until(check, timeout = 20_000) {
  const deadline = Date.now() + timeout;
  while (!check()) {
    if (Date.now() > deadline) {
      throw new Error('Watch test timed out');
    }
    await delay(100);
  }
}
void test('watcher refreshes after edits while a stale graph stays out of the brief', async (t) => {
  const f = await fixture(t);
  const child = spawn(process.execPath, [tool, 'watch'], { cwd: f.dir, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  for (const s of [child.stdout, child.stderr]) {
    s.on('data', (chunk) => {
      log += chunk;
    });
  }
  const done = once(child, 'close');
  try {
    await until(() => log.includes('Watching TS') || child.exitCode !== null);
    assert.equal(child.exitCode, null, log);
    const before = f.snapshot.inputs().digest;
    appendFileSync(f.at(f.app), '\n// adding a second operation\nexport function newCredit(){ return 1; }\n');
    assert.match(f.brief('ledger', 'post'), /Graphify stale/);
    assert.match(run(f.dir, ['query', 'newCredit'], false), /stale/);
    await until(() => f.snapshot.currentGraph().state === 'local');
    assert.notEqual(f.snapshot.inputs().digest, before);
    assert.match(f.impact('ledger', 'newCredit'), /operations\/deposit\/execute\.ts/);
  } finally {
    child.kill();
    await done;
  }
});
