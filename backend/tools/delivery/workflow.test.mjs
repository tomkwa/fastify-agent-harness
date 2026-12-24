import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { digest, issue, stages, validName } from './protocol.mjs';
import { accept, complete, configOf, delivery, git, readJSON, rebase, save, state, tree } from './workflow.mjs';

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
      if (round > 1) {
        assert.equal(state(id).todo, 'arbiter');
        f.submit({ findings: [issueOne] });
      }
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

void test('an approval in between does not refill the review budget', (t) => {
  const f = fixture(t);
  let version = 0;
  const reject = () => {
    writeDoc('idea', documents.idea + ' version ' + ++version);
    f.submit({ findings: [issueOne] });
  };
  const keep = () => {
    assert.equal(state(id).todo, 'arbiter');
    f.submit({ findings: [issueOne] });
  };
  const settle = () => {
    writeDoc('idea', documents.idea + ' version ' + ++version);
    f.submit({ resolved: ['S1'] });
  };
  reject();
  settle();
  reject();
  keep();
  settle();
  assert.equal(state(id).stage, 'refine');
  reject();
  keep();
  assert.equal(state(id).todo, 'restart');
  f.submit();
  settle();
  reject();
  assert.equal(state(id).request, undefined);
  reject();
  keep();
  assert.equal(state(id).request, undefined);
  reject();
  keep();
  assert.equal(state(id).todo, 'restart');
});

void test('from the second rejection an arbiter sorts the findings, and only a reviewer approves', (t) => {
  const f = fixture(t);
  f.through('refine');
  const rare = { ...issueOne, id: 'S2', severity: 'should', evidence: 'A blank ID typed with an invisible sign.' };
  writeDoc('spec');
  f.submit({ findings: [issueOne, rare] });
  assert.notEqual(state(id).todo, 'arbiter');
  writeDoc('spec', documents.spec + ' Second version.');
  f.submit({ findings: [issueOne, rare] });
  // An edit does not skip the arbiter, who then decides about the edited text.
  writeDoc('spec', documents.spec + ' Third version.');
  assert.equal(state(id).todo, 'arbiter');
  assert.deepEqual(state(id).request.header.pending, ['S1', 'S2']);
  assert.throws(() => f.submit({ role: 'product' }), /role/i);
  assert.throws(() => f.submit({ findings: [issueOne] }), /retain|resolve/i);
  assert.throws(() => f.submit({ findings: [{ ...issueOne, severity: 'should' }], resolved: ['S2'] }), /downgrade/i);
  assert.throws(() => f.submit({ findings: [{ ...issueOne, id: 'X1' }], resolved: ['S1', 'S2'] }), /open findings/i);
  const later = { ...rare, id: 'L1', severity: 'nit', fix: 'Matters once IDs are typed by hand.' };
  f.submit({ findings: [issueOne, later], resolved: ['S2'] });
  // Only what the arbiter kept goes back to the author, and the text has to change.
  assert.equal(state(id).request, undefined);
  assert.deepEqual(state(id).findings.filter((x) => x.severity !== 'nit').map((x) => x.id), ['S1']);
  writeDoc('spec', documents.spec + ' Fourth version.');
  const next = state(id);
  assert.equal(next.round, 3);
  assert.deepEqual(next.pending, ['S1']);
  assert.deepEqual(next.request.previous.settled.map((x) => [x.closed, x.later]), [[['S2'], [later]]]);
  // A later stage learns it too.
  f.submit({ resolved: ['S1'] });
  f.submit();
  writeDoc('plan');
  assert.deepEqual(state(id).request.previous, { settled: next.request.previous.settled });
});

void test('an arbiter who closes everything asks for one more review of the same text, and the cap still ends it', (t) => {
  const f = fixture(t);
  const close = () => f.submit({ resolved: ['S1'] });
  writeDoc('idea');
  f.submit({ findings: [issueOne] });
  writeDoc('idea', documents.idea + ' version 2');
  f.submit({ findings: [issueOne] });
  close();
  assert.equal(state(id).stage, 'idea');
  assert.equal(state(id).todo, 'review');
  for (const todo of ['review', 'restart']) {
    f.submit({ findings: [issueOne] });
    assert.equal(state(id).todo, 'arbiter');
    close();
    assert.equal(state(id).todo, todo);
  }
  f.submit();
  f.submit();
  assert.equal(state(id).stage, 'refine');
});

for (const stage of ['spec', 'pr']) {
  void test('an arbiter who closes everything at ' + stage + ' leaves the approval to a reviewer', (t) => {
    const f = fixture(t);
    f.through(stage === 'spec' ? 'refine' : 'review');
    for (const version of [' First.', ' Second.']) {
      writeDoc(stage, documents[stage] + version);
      f.submit({ findings: [issueOne] });
    }
    assert.equal(state(id).todo, 'arbiter');
    f.submit({ resolved: ['S1'] });
    assert.equal(state(id).stage, stage);
    assert.equal(state(id).todo, 'review');
    f.submit();
    assert.equal(state(id).todo, stage === 'spec' ? 'decision' : 'check');
  });
}

void test('a ledger from before the arbiter stays valid, with its third rejection and its restart', (t) => {
  const f = fixture(t);
  for (const version of [1, 2]) {
    writeDoc('idea', documents.idea + ' version ' + version);
    f.submit({ findings: [issueOne] });
  }
  // The old workflow asked for a third review here and then for a restart, without an arbiter.
  for (const [kind, role] of [['review', 'reviewer'], ['restart', 'product']]) {
    const events = readJSON(log);
    const last = events.at(-1);
    const review = events.findLast((e) => e.header.kind === 'review');
    const header = {
      ...last.header, kind, role,
      parent: kind === 'review' ? last.header.parent : digest(last),
      link: digest(last),
      previous: digest({ hash: digest(last), answer: review.answer }),
      round: review.header.round + 1,
      pending: kind === 'review' ? ['S1'] : [],
    };
    const findings = kind === 'review' ? [issueOne, { ...issueOne, id: 'S2' }] : [];
    const answer = { stage: 'idea', verdict: findings.length ? 'CHANGES' : 'APPROVE', summary: 'Old entry.', findings, resolved: [] };
    const channel = kind === 'review' ? 'subagent' : 'chat';
    save(log, [...events, { header, answer, channel, checksum: digest([header, answer, channel]) }]);
    assert.equal(state(id).todo, kind === 'review' ? 'arbiter' : 'review');
  }
  writeDoc('idea', documents.idea + ' version 4');
  f.submit({ resolved: ['S1', 'S2'] });
  assert.equal(state(id).stage, 'refine');
});

const ending = (line) => '\n\n## After the yes\n\n' + line + '\n';

void test('the consent is one Delivery line at the end of SPEC', () => {
  const merge = 'Delivery: merge acme/shop';
  const example = '```markdown' + ending(merge) + '```\n';
  assert.deepEqual(delivery('AC1' + ending(merge)), { to: 'merge', repo: 'acme/shop' });
  assert.deepEqual(delivery(example + ending('Delivery: pull request acme/shop')), { to: 'pull request', repo: 'acme/shop' });
  assert.equal(delivery('AC1' + ending('Delivery: local')).to, 'local');
  for (const unclear of [
    undefined, 'AC1\n' + merge + '\n', 'AC1' + ending('Delivery: merge'), 'AC1' + ending('Delivery: local acme/shop'),
    'AC1' + ending(merge + '\nDelivery: local'), example + ending('The user decides later.'), 'AC1\n\n' + example,
    'AC1' + ending('The user decides later.') + '\n## Notes\n\n' + merge + '\n',
  ]) {
    assert.equal(delivery(unclear), null, unclear);
  }
});

void test('with a Delivery line in the approved SPEC only a reviewer decides about PLAN', (t) => {
  const f = fixture(t);
  f.through('refine');
  const spec = (line) => writeDoc('spec', documents.spec + ending(line));
  spec('Delivery: merge acme/shop');
  f.submit();
  assert.equal(state(id).todo, 'decision');
  f.submit();
  writeDoc('plan');
  f.submit();
  assert.equal(state(id).stage, 'build');
  // The yes was for that text. Another destination is another question.
  spec('Delivery: merge acme/other');
  f.submit();
  assert.equal(state(id).todo, 'decision');
  f.submit();
  // Without a complete line the user sees the plan too.
  spec('Delivery: merge');
  f.submit();
  f.submit();
  f.submit();
  assert.equal(state(id).stage, 'plan');
  assert.equal(state(id).todo, 'decision');
});

// Both work on the current fixture: land puts the feature on main, next starts another one there.
function land(message = 'First part') {
  git('add', '-A');
  git('commit', '-qm', message);
  git('branch', '-f', 'main');
}
function next(name, text) {
  git('switch', '-qc', 'feature/' + name, 'main');
  const dir = '.features/' + name + '/';
  mkdirSync(dir, { recursive: true });
  save(dir + 'config.json', { id: name, base: git('rev-parse', 'HEAD').trim(), risk: 'standard' });
  for (const [doc, body] of [['IDEA', 'Later part'], ['REFINE', 'As approved'], ['SPEC', text]]) {
    writeFileSync(dir + doc + '.md', body + '\n');
    accept(name, receipt(state(name).request));
  }
  const { stage, todo } = state(name);
  git('add', '-A');
  git('commit', '-qm', name);
  return stage === 'spec' ? todo : stage;
}

void test('one yes covers the next part, complete, unchanged, in order and once', (t) => {
  const f = fixture(t);
  const merge = ending('Delivery: merge acme/shop').trimEnd();
  const part = (body, end = merge) => 'Part of: ' + id + '\nAC1 ' + body + end;
  const search = part('Search orders.\n\n```json\n{"note":"x"}\n```\n\nAC2 Wait for the old tills.');
  const exported = part('Export all orders.');
  const loose = part('Print orders.', ending('Delivery: merge acme/other').trimEnd());
  f.through('idea');
  writeDoc('refine', [
    documents.refine, '```markdown', part('Rejected.'), '```', '', '## Later PRs', '',
    ...[search, exported, loose].flatMap((text) => ['````markdown', text, '````', '']),
  ].join('\n'));
  f.submit();
  writeDoc('spec', documents.spec + merge);
  f.submit();
  land();
  // The user has not approved the first SPEC yet.
  assert.equal(next('early', search), 'decision');
  git('switch', '-q', 'feature/' + id);
  f.submit();
  land('Approved');
  for (const [name, text] of [
    ['changed', search.replace('Search orders', 'Search orders and customers')],
    ['cut', search.replace('\n\nAC2 Wait for the old tills.', '')],
    ['unknown', search.replace(id, 'unknown')],
    ['rejected', part('Rejected.')],
    ['too-early', exported],
  ]) {
    assert.equal(next(name, text), 'decision', name);
  }
  // Two sessions start the same part. Once one of them is on main, the other needs a yes.
  assert.equal(next('twin', search), 'plan');
  assert.equal(next('search', search), 'plan');
  git('branch', '-f', 'main');
  git('switch', '-q', 'feature/twin');
  git('merge', '-q', '--no-edit', 'main');
  rebase('twin');
  assert.equal(state('twin').todo, 'decision');
  git('add', '-A');
  git('commit', '-qm', 'Rebased');
  assert.equal(next('search-again', search), 'decision');
  assert.equal(next('export', exported), 'plan');
  git('branch', '-f', 'main');
  // It would end elsewhere than the part the user approved with it.
  assert.equal(next('print', loose), 'decision');
});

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
    if (i) {
      f.submit({ findings: [issueOne] });
    }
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

// Another feature lands on main while this one waits: its metadata, code and test.
function mainMoves(files) {
  git('switch', '-q', 'main');
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(join(path, '..'), { recursive: true });
    writeFileSync(path, body);
  }
  git('add', '.');
  git('commit', '-qm', 'Merge another feature');
  git('switch', '-q', 'feature/' + id);
  return git('rev-parse', 'main').trim();
}
const other = { '.features/other/config.json': '{}\n', 'other.ts': 'export const other = 1;\n' };

void test('after main moves, rebase keeps SPEC and PLAN, repeats proof and code reviews, then passes CI', (t) => {
  const f = fixture(t);
  f.ready();
  git('commit', '-qm', 'Feature');
  const main = mainMoves(other);
  assert.throws(() => complete(id, main), /Base changed\. .*pnpm factory rebase order-discounts/);
  git('rebase', '-q', 'main');
  for (const step of [() => state(id), () => complete(id), () => complete(id, main)]) {
    assert.throws(step, /Main moved into this branch.*pnpm factory rebase order-discounts/);
  }
  rebase(id);
  const moved = state(id);
  assert.deepEqual(moved.passed, ['idea', 'refine', 'spec', 'plan']);
  assert.match(moved.todo, /Stale proof/);
  save(folder + '/proof.json', { base: main, tree: tree(), exit: 0, command: 'pnpm verify' });
  const { payload } = state(id).request;
  assert.deepEqual(payload.files, ['amount.ts']);
  assert.doesNotMatch(payload.diff, /other/);
  for (const stage of ['build', 'review', 'pr']) {
    assert.equal(state(id).stage, stage);
    f.submit();
  }
  git('add', folder);
  assert.equal(complete(id).stage, 'ready');
  git('commit', '-qm', 'Feature on the current main');
  assert.equal(complete(id, main).stage, 'ready');
  assert.throws(() => complete(id, f.base), /Base changed/);
  // Touching a file from main later still reopens the plan.
  writeFileSync('other.ts', 'export const other = 2;\n');
  git('add', 'other.ts');
  assert.equal(state(id).stage, 'plan');
  assert.deepEqual(state(id).request.payload.main.files, ['other.ts']);
  assert.throws(() => complete(id, main), /Blocked at plan/);
});

void test('main changing a file the feature also changes reopens the plan review and decision, not SPEC', (t) => {
  const f = fixture(t);
  f.ready();
  git('commit', '-qm', 'Feature');
  mainMoves({ 'amount.ts': 'export const amount = 95;\n' });
  assert.throws(() => git('rebase', '-q', 'main'));
  assert.throws(() => rebase(id), /Resolve merge conflicts/);
  writeFileSync('amount.ts', 'export const amount = 90;\n');
  git('add', 'amount.ts');
  git('-c', 'core.editor=true', 'rebase', '--continue');
  rebase(id);
  const reopened = state(id);
  assert.deepEqual(reopened.passed, ['idea', 'refine', 'spec']);
  assert.equal(reopened.stage, 'plan');
  assert.equal(reopened.todo, 'review');
  assert.deepEqual(reopened.request.payload.main.files, ['amount.ts']);
  assert.match(reopened.request.payload.main.diff, /\+export const amount = 95;/);
  f.submit();
  assert.equal(state(id).todo, 'decision');
  f.submit();
  assert.equal(state(id).stage, 'build');
});

function commit(...args) {
  const result = spawnSync('git', ['commit', ...args], { encoding: 'utf8' });
  return { status: result.status, out: result.stdout + result.stderr };
}
const short = (out) => assert.doesNotMatch(out, /^\s+at |node:internal|Node\.js v/m);
// Lefthook skips the hook when the index equals HEAD, so each resolution keeps something of both sides.
function resolve(theirs) {
  writeFileSync('amount.ts', 'export const amount = 90; // over ' + theirs + '\n');
  git('add', 'amount.ts');
}

void test('with the git hooks installed, a merge of main commits and names the rebase; other commits get a short message', (t) => {
  const f = fixture(t);
  f.ready();
  git('commit', '-qm', 'Feature');
  // The project's own pre-commit hook. Its files stay out of the feature tree.
  const real = join(import.meta.dirname, '../..');
  writeFileSync('.git/info/exclude', 'tools/\nnode_modules/\nlefthook.yml\n');
  for (const path of ['tools/hooks/staged.mjs', 'tools/hooks/files.mjs', 'tools/delivery', 'lefthook.yml']) {
    cpSync(join(real, path), path, { recursive: true });
  }
  mkdirSync('node_modules/.bin', { recursive: true });
  for (const name of ['lefthook', 'oxlint']) {
    symlinkSync(join(real, 'node_modules/.bin', name), 'node_modules/.bin/' + name);
  }
  execFileSync('node_modules/.bin/lefthook', ['install'], { stdio: 'pipe' });

  // Merging another branch is no exemption: the hook refuses with the factory's own message.
  git('switch', '-qc', 'side', f.base);
  writeFileSync('amount.ts', 'export const amount = 80;\n');
  git('commit', '-qam', 'Side change');
  git('switch', '-q', 'feature/' + id);
  assert.throws(() => git('merge', '-q', 'side'));
  resolve(80);
  const side = commit('--no-edit');
  assert.notEqual(side.status, 0, side.out);
  assert.match(side.out, /\[FACTORY\] Blocked at build\. Stale proof\. Run pnpm factory prove order-discounts/);
  short(side.out);
  git('merge', '--abort');

  // Main touching the same file: the merge commit goes through and names the next step.
  mainMoves({ 'amount.ts': 'export const amount = 95;\n' });
  assert.throws(() => git('merge', '-q', 'main'));
  resolve(95);
  assert.throws(() => rebase(id), /Update main and bring it/);
  const merged = commit('--no-edit');
  assert.equal(merged.status, 0, merged.out);
  assert.match(merged.out, /\[FACTORY\] Committing the merge of main\. Next factory step: pnpm factory rebase order-discounts\./);
  // Until the rebase, a feature commit is refused with the same step, never a stack trace.
  writeFileSync('early.ts', 'export const early = 1;\n');
  git('add', 'early.ts');
  const early = commit('-qm', 'Too early');
  assert.notEqual(early.status, 0, early.out);
  assert.match(early.out, /\[FACTORY\] Main moved into this branch after its recorded base\. Run pnpm factory rebase order-discounts\./);
  short(early.out);
  rebase(id);
  assert.equal(state(id).stage, 'plan');
  assert.deepEqual(state(id).request.payload.main.files, ['amount.ts']);
  // A hand-written MERGE_HEAD of a main the branch already contains is no merge.
  writeFileSync('.git/MERGE_HEAD', git('rev-parse', 'main'));
  const forged = commit('-qm', 'Forged merge');
  assert.notEqual(forged.status, 0, forged.out);
  assert.match(forged.out, /\[FACTORY\] Blocked at plan\. review/);
  short(forged.out);
});

void test('a recorded base must be a commit of main inside the branch, and cannot be dropped later', (t) => {
  const f = fixture(t);
  f.ready();
  git('commit', '-qm', 'Feature');
  // Hiding the feature's own commit behind a forged base.
  save(folder + '/base.json', { base: git('rev-parse', 'HEAD').trim() });
  assert.throws(() => state(id), /Invalid base\.json/);
  rmSync(folder + '/base.json');
  assert.throws(() => rebase(id), /Update main and bring it/);
  const main = mainMoves(other);
  assert.throws(() => rebase(id), /Update main and bring it/);
  save(folder + '/base.json', { base: main });
  assert.throws(() => state(id), /Invalid base\.json/);
  rmSync(folder + '/base.json');
  git('merge', '-q', 'main', '-m', 'Merge main');
  assert.throws(() => state(id), /Main moved into this branch/);
  rebase(id);
  assert.match(state(id).todo, /Stale proof/);
  rmSync(folder + '/base.json');
  assert.throws(() => state(id), /Main moved into this branch/);
  // A stale local main does not hide a newer origin/main that the branch already contains.
  rebase(id);
  git('add', folder);
  git('commit', '-qm', 'Refresh');
  git('switch', '-q', '--detach', 'main');
  writeFileSync('upstream.ts', 'export const upstream = 1;\n');
  git('add', 'upstream.ts');
  git('commit', '-qm', 'Upstream');
  const upstream = git('rev-parse', 'HEAD').trim();
  git('update-ref', 'refs/remotes/origin/main', upstream);
  git('switch', '-q', 'feature/' + id);
  git('merge', '-q', upstream, '-m', 'Merge origin/main');
  assert.throws(() => state(id), /Main moved into this branch/);
  rebase(id);
  assert.equal(readJSON(folder + '/base.json').base, upstream);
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
