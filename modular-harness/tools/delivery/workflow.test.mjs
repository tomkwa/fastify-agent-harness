import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { issue, stages, validName } from './protocol.mjs';
import { accept, complete, configOf, git, readJSON, save, state, tree } from './workflow.mjs';

const id = 'order-discounts';
const folder = '.features/' + id;
const log = folder + '/ledger.json';
const documents = {
  idea: 'Discounts for trusted requests',
  refine: 'Percentages only. Coupons excluded.',
  spec: 'AC1 Round once. AC2 Compare both inputs on retry.',
  plan: 'T1 AC1 test domain. T2 AC2 persist both values.',
  build: 'RED then GREEN evidence for AC1 and AC2',
  review: 'Compared retry against the stored inputs.',
  pr: '# Order discounts\nVerify retries against both original values.',
};
const issueOne = {
  id: 'S1',
  severity: 'blocker',
  where: 'AC2',
  evidence: '100 at 10% and 90 at 0% yield the same price.',
  fix: 'Persist both original values.',
};
function writeDoc(stage, body = documents[stage]) {
  writeFileSync(folder + '/' + stage.toUpperCase() + '.md', body);
}

function receipt(request, { findings = [], resolved = [], role = request.header.role } = {}) {
  return issue(
    request,
    {
      stage: request.stage,
      verdict: findings.some((f) => f.severity !== 'nit') ? 'CHANGES' : 'APPROVE',
      summary: 'Synthetic verdict in a temporary Git repository.',
      findings,
      resolved,
    },
    role,
  );
}

function fixture(t, risk = 'standard') {
  // Node's test runner isolates this file in its own process. Tests here run serially.
  const cwd = process.cwd();
  const env = process.env;
  const dir = mkdtempSync(join(tmpdir(), 'factory review '));
  t.after(() => {
    process.chdir(cwd);
    process.env = env;
    rmSync(dir, { recursive: true, force: true });
  });
  process.env = {
    PATH: env.PATH,
    HOME: dir,
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
  };
  process.chdir(dir);
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'tests@example.invalid');
  git('config', 'user.name', 'Test');
  writeFileSync('amount.ts', 'export const amount = 100;\n');
  git('add', 'amount.ts');
  git('commit', '-qm', 'Baseline');
  const base = git('rev-parse', 'HEAD').trim();
  git('switch', '-qc', 'feature/' + id);
  mkdirSync(folder, { recursive: true });
  save(folder + '/config.json', { id, base, risk });

  function submit(options) {
    const { request } = state(id);
    assert.ok(request);
    accept(id, receipt(request, options));
  }

  function implement() {
    writeFileSync('amount.ts', 'export const amount = 90;\n');
    git('add', 'amount.ts');
    // Bind a fixture proof to this staged file. No real application checks are claimed.
    save(folder + '/proof.json', { base, tree: tree(), exit: 0, command: 'pnpm verify' });
  }

  function through(end) {
    for (const stage of stages) {
      writeDoc(stage);
      if (stage === 'build') {
        implement();
      }
      const current = state(id);
      assert.equal(current.stage, stage);
      assert.equal(current.request.header.role, 'reviewer');
      submit();
      if (stage === 'spec' || stage === 'plan') {
        assert.equal(state(id).request.header.role, 'product');
        submit();
      }
      if (stage === end) {
        break;
      }
    }
  }

  function ready() {
    through('pr');
    git('add', folder);
    assert.equal(complete(id, base).stage, 'ready');
  }

  return { base, receipt, submit, implement, through, ready };
}

void test('all seven stages and both product checkpoints verify again after commit', (t) => {
  const f = fixture(t);
  f.ready();
  const records = readJSON(log);
  assert.deepEqual(
    records.map((r) => r.header.stage),
    ['idea', 'refine', 'spec', 'spec', 'plan', 'plan', 'build', 'review', 'pr'],
  );
  git('commit', '-qm', 'Reviewed implementation');
  assert.deepEqual(complete(id, f.base).passed, stages);
  assert.throws(() => complete(id, git('rev-parse', 'HEAD').trim()), /base/i);
});

void test('a PR draft cannot skip the idea, and a product decision cannot replace review', (t) => {
  const f = fixture(t);
  writeDoc('pr');
  assert.equal(state(id).stage, 'idea');
  assert.throws(() => complete(id, f.base), /idea/);
  writeDoc('idea');
  assert.throws(() => f.submit({ role: 'product' }), /role/i);
  assert.equal(state(id).stage, 'idea');
});

void test('a reviewer cannot register the chat decision', (t) => {
  const f = fixture(t);
  f.through('refine');
  writeDoc('spec');
  f.submit();
  assert.equal(state(id).todo, 'decision');
  assert.throws(() => f.submit({ role: 'reviewer' }), /role/i);
});

void test('an altered verdict or an event for an older revision fails before import', (t) => {
  const f = fixture(t);
  writeDoc('idea');
  const event = f.receipt(state(id).request);
  const tampered = structuredClone(event);
  tampered.answer.summary = 'Changed by the author';
  assert.throws(() => accept(id, tampered), /checksum/i);
  writeDoc('idea', 'Changed scope');
  assert.throws(() => accept(id, event), /stale/i);
});

void test('removing a receipt breaks the recorded dependency chain', (t) => {
  const f = fixture(t);
  f.through('plan');
  const records = readJSON(log);
  records.splice(1, 1);
  save(log, records);
  assert.throws(() => state(id), /history|parent|receipt|checkpoint|order|phase/i);
});

void test('editing approved SPEC reopens specification and invalidates the plan', (t) => {
  const f = fixture(t);
  f.through('plan');
  writeDoc('spec', documents.spec + ' Compare normalized input.');
  assert.deepEqual(state(id).passed, ['idea', 'refine']);
  f.submit();
  f.submit();
  assert.equal(state(id).stage, 'plan');
});

void test('a changed plan must be reviewed again even when the code tree is unchanged', (t) => {
  const f = fixture(t);
  f.ready();
  writeDoc('plan', documents.plan + ' New storage owner.');
  assert.equal(state(id).stage, 'plan');
  f.submit();
  f.submit();
  assert.equal(state(id).stage, 'build');
});

void test('changed or untracked implementation files invalidate the reviewed build', (t) => {
  const f = fixture(t);
  f.ready();
  writeFileSync('extra.ts', 'export const extra = 1;');
  assert.throws(() => complete(id, f.base), /stage|untracked/i);
  rmSync('extra.ts');
  writeFileSync('amount.ts', 'export const amount = 1;');
  assert.throws(() => complete(id, f.base), /stage/i);
  git('add', 'amount.ts');
  assert.equal(state(id).stage, 'build');
  assert.match(state(id).todo, /prove/);
  assert.throws(() => complete(id, f.base), /build/i);
});

void test('a forged state file is outside the permitted feature artifacts', (t) => {
  const f = fixture(t);
  f.ready();
  save(folder + '/STATE.json', { status: 'APPROVE' });
  git('add', folder);
  assert.throws(() => complete(id, f.base), /metadata/i);
});

void test('a plan must cover every acceptance criterion before review', (t) => {
  const f = fixture(t);
  f.through('spec');
  writeDoc('plan', 'T1 AC1 Round once');
  assert.throws(() => state(id), /AC2/);
});

void test('an unresolved blocker prevents resubmitting unchanged work or silently dropping the ID', (t) => {
  const f = fixture(t);
  f.through('refine');
  writeDoc('spec');
  f.submit({ findings: [issueOne] });
  assert.equal(state(id).request, undefined);
  writeDoc('spec', documents.spec + ' Compare normalized input.');
  const current = state(id);
  assert.equal(current.round, 2);
  assert.deepEqual(current.pending, ['S1']);
  assert.throws(() => f.submit(), /retain|resolve/i);
  f.submit({ resolved: ['S1'] });
  assert.equal(state(id).todo, 'decision');
});

for (const [risk, limit] of [
  ['standard', 3],
  ['high', 5],
]) {
  void test(risk + ' review budget stops at ' + limit + ' and requires a chat restart, not approval', (t) => {
    const f = fixture(t, risk);
    for (let round = 1; round <= limit; round++) {
      writeDoc('idea', documents.idea + ' version ' + round);
      assert.equal(state(id).round, round);
      f.submit({ findings: [issueOne] });
    }
    const stopped = state(id);
    assert.equal(stopped.todo, 'restart');
    assert.equal(stopped.request.header.role, 'product');
    assert.throws(() => f.submit({ role: 'reviewer' }), /role/i);
    f.submit();
    writeDoc('idea', 'New evidence for retry identity');
    assert.equal(state(id).round, 1);
    assert.deepEqual(state(id).pending, ['S1']);
    f.submit({ resolved: ['S1'] });
    assert.equal(state(id).stage, 'refine');
  });
}

void test('feature IDs reject traversal and shell fragments', () => {
  for (const value of ['../main', '..', '-foo', 'two--words', 'a;b', 'a/b', 'UPPER', 'x'.repeat(49)]) {
    assert.equal(validName(value), false);
    assert.throws(() => configOf(value), /invalid ID/i);
  }
});

void test('restarting an exhausted code review after re-verifying build still requires pending IDs', (t) => {
  const f = fixture(t);
  f.through('build');
  for (let i = 0; i < 3; i++) {
    writeDoc('review', 'Investigate the changed amount ' + i);
    f.submit({ findings: [issueOne] });
  }
  writeDoc('build', documents.build + ' Updated the evidence.');
  f.submit();
  assert.equal(state(id).todo, 'restart');
  f.submit();
  assert.deepEqual(state(id).pending, ['S1']);
  f.submit({ resolved: ['S1'] });
  assert.equal(state(id).stage, 'pr');
});

void test('review is portable across user Git diff preferences', (t) => {
  const f = fixture(t);
  f.ready();
  git('config', 'diff.noprefix', 'true');
  assert.equal(complete(id, f.base).stage, 'ready');
});

void test('three clients block business writes before plan, permit Markdown, then reopen after edits', async (t) => {
  const { execFileSync } = await import('node:child_process');
  const { cpSync } = await import('node:fs');
  const fixtureState = fixture(t);
  for (const name of [
    'hooks/factory.mjs',
    'hooks/files.mjs',
    'delivery/protocol.mjs',
    'delivery/workflow.mjs',
    'delivery/repository.mjs',
    'delivery/gates.mjs',
    'delivery/evidence.mjs',
  ]) {
    cpSync(join(import.meta.dirname, '..', name), join('tools', name));
  }
  const attempt = (client, path) => {
    const tool_input =
      client === 'codex'
        ? { command: '*** Begin Patch\n*** Update File: ' + path + '\n*** End Patch' }
        : { file_path: path };
    const result = JSON.parse(
      execFileSync(process.execPath, ['tools/hooks/factory.mjs', client], {
        input: JSON.stringify({ tool_input }),
        env: { ...process.env },
        encoding: 'utf8',
      }),
    );
    return client === 'cursor' ? result.permission : result.hookSpecificOutput?.permissionDecision;
  };
  const clients = ['cursor', 'codex', 'claude'];
  for (const client of clients) {
    assert.equal(attempt(client, 'amount.ts'), 'deny');
    assert.equal(attempt(client, folder + '/ledger.json'), 'deny');
    assert.equal(attempt(client, folder + '/SPEC.md'), undefined);
  }
  fixtureState.through('plan');
  for (const client of clients) {
    assert.equal(attempt(client, 'amount.ts'), undefined);
  }
  writeDoc('spec', documents.spec + ' New scope.');
  for (const client of clients) {
    assert.equal(attempt(client, 'amount.ts'), 'deny');
  }
});
