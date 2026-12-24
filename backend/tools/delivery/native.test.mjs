import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('./cli.mjs', import.meta.url));
const id = 'order-discounts';

const amountTest = (expected) =>
  "import { amount } from './amount.ts';\nimport assert from 'node:assert/strict';\nassert.equal(amount, " +
  expected +
  ');\n';

// Each call is a new process. No inherited provider credentials, agent CLI or network service is needed.
function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'native factory '));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const options = {
    cwd,
    env: { PATH: process.env.PATH, HOME: cwd, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' },
    encoding: 'utf8',
    stdio: 'pipe',
    timeout: 10_000,
  };
  const ci = (branch, base) =>
    execFileSync(process.execPath, [cli, 'ci', id, base], {
      ...options,
      env: { ...options.env, FACTORY_HEAD_REF: branch },
    });
  const git = (...args) => execFileSync('git', args, options).trim();
  const write = (file, contents) => writeFileSync(join(cwd, file), contents);
  const call = (args, input = '') => execFileSync(process.execPath, [cli, ...args], { ...options, input });
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Factory test');
  git('config', 'user.email', 'test@example.invalid');
  write('amount.ts', 'export const amount = 100;\n');
  write('package.json', JSON.stringify({ type: 'module', scripts: { verify: 'node amount.test.mjs' } }));
  write('amount.test.mjs', amountTest(100));
  git('add', '.');
  git('commit', '-qm', 'Baseline');
  call(['new', id]);
  assert.equal(git('branch', '--show-current'), 'feature/' + id);

  function run(stage, action, agent = 'sol-reviewer') {
    const next = JSON.parse(call(['run', id]));
    assert.equal(next.id, id);
    assert.equal(next.stage, stage);
    assert.equal(next.action, action);
    if (action === 'spawn' || action === 'wait-for-user') {
      assert.match(next.ticket, /\S/);
    }
    if (action === 'spawn') {
      assert.ok(next.prompt.includes(next.ticket));
      assert.equal(next.agent, agent);
      const packet = JSON.parse(readFileSync(join(cwd, next.packet), 'utf8'));
      assert.equal(packet.stage, stage);
      assert.equal(packet.focus.mode, next.scope);
      assert.equal(
        packet.payload.documents[stage.toUpperCase() + '.md'],
        readFileSync(join(cwd, next.document), 'utf8'),
      );
    }
    return next;
  }

  const doc = (stage, text) => write('.features/' + id + '/' + stage.toUpperCase() + '.md', text);
  const approve = (task) => call(['approve', id, task.ticket]);
  function submit(task, changes = {}) {
    // Simulate only the native subagent's structured answer, never the state machine.
    const answer = {
      stage: task.stage,
      verdict: 'APPROVE',
      summary: 'Checked the discount example against the current requirements.',
      findings: [],
      resolved: [],
      ...changes,
    };
    return call(['submit', id, task.ticket, '-'], JSON.stringify(answer));
  }
  function review(stage, text) {
    doc(stage, text);
    submit(run(stage, 'spawn'));
  }
  const forgetSession = (stage) => {
    const packet = join(cwd, git('rev-parse', '--git-path', 'factory-session'), id + '.json');
    rmSync(stage ? packet + '.' + stage : packet);
  };
  return { cwd, ci, git, write, call, doc, run, approve, submit, review, forgetSession };
}

void test('native review waits for a response, rejects prose and requires each open ID on re-review', (t) => {
  const { cwd, call, run, doc, approve, submit, write } = fixture(t);
  run('idea', 'author');
  doc('idea', 'Discounts for orders.');
  const task = run('idea', 'spawn');
  assert.equal(task.scope, 'full');
  assert.throws(() => approve(task), /Wrong role/);
  assert.throws(() => call(['submit', id, task.ticket, '-']), /Review JSON/);
  assert.throws(() => call(['submit', id, task.ticket, '-'], 'APPROVE'), /Review JSON/);
  assert.equal(run('idea', 'spawn').ticket, task.ticket);
  const packet = JSON.parse(call(['request', id]));
  packet.payload.documents['IDEA.md'] = 'Outdated reviewer copy';
  write(task.packet, JSON.stringify(packet));
  assert.throws(() => submit(task), /Use run/);
  assert.equal(run('idea', 'spawn').ticket, task.ticket);
  const finding = {
    id: 'S1',
    severity: 'blocker',
    where: 'IDEA.md',
    evidence: 'The discount unit is undefined.',
    fix: 'Specify percentages or a fixed amount.',
  };
  submit(task, { verdict: 'CHANGES', findings: [finding], summary: finding.evidence });
  run('idea', 'author');
  doc('idea', 'Percentage discounts for orders.');
  const revised = run('idea', 'spawn');
  assert.notEqual(revised.ticket, task.ticket);
  assert.equal(revised.round, 2);
  assert.equal(revised.scope, 'delta');
  const { focus, payload } = JSON.parse(call(['request', id]));
  assert.deepEqual(focus.changed, ['IDEA.md']);
  assert.deepEqual(focus.priorText, { 'IDEA.md': 'Discounts for orders.' });
  assert.equal(payload.documents['IDEA.md'], 'Percentage discounts for orders.');
  assert.match(revised.prompt, /S1/);
  assert.throws(() => submit(revised), /Resolve or retain/);
  // A second rejection brings the arbiter. The reviewer after it still sees what changed since the last review.
  submit(revised, { verdict: 'CHANGES', findings: [finding], summary: finding.evidence });
  const dispute = run('idea', 'spawn', 'sol-arbiter');
  assert.match(dispute.prompt, /now, later or drop for each pending ID: S1/);
  submit(dispute, { verdict: 'CHANGES', findings: [finding], summary: 'S1 stays.' });
  run('idea', 'author');
  doc('idea', 'Percentage discounts from 1 to 50 for orders.');
  const third = run('idea', 'spawn');
  assert.equal(third.scope, 'delta');
  assert.deepEqual(JSON.parse(call(['request', id])).focus.priorText, { 'IDEA.md': 'Percentage discounts for orders.' });
  submit(third, { resolved: ['S1'] });
  run('refine', 'author');
  // A comparison left from another checkout is not relabelled. The reviewer after the arbiter gets everything.
  doc('refine', 'Percentages only.');
  const cache = run('refine', 'spawn').packet + '.refine';
  submit(run('refine', 'spawn'), { verdict: 'CHANGES', findings: [finding], summary: finding.evidence });
  const stale = readFileSync(join(cwd, cache), 'utf8');
  doc('refine', 'Percentages only. Coupons excluded.');
  submit(run('refine', 'spawn'), { verdict: 'CHANGES', findings: [finding], summary: finding.evidence });
  write(cache, stale);
  submit(run('refine', 'spawn', 'sol-arbiter'), { resolved: ['S1'] });
  assert.equal(run('refine', 'spawn').scope, 'full');
});

void test('publish through the CLI obeys the Delivery line the user approved', (t) => {
  const { call, git, write, run, approve, review } = fixture(t);
  git('remote', 'add', 'origin', 'https://github.com/acme/shop.git');
  review('idea', 'Percentage discounts for orders.');
  review('refine', 'Only a fixed 10% discount.');
  review('spec', 'AC1 For an amount of 100 charge 90.\n\n## After the yes\n\nDelivery: local\n');
  approve(run('spec', 'wait-for-user'));
  review('plan', 'T1 AC1 Test the discounted amount before changing it.');
  write('amount.test.mjs', amountTest(90));
  write('amount.ts', 'export const amount = 90;\n');
  git('add', '.');
  call(['prove', id]);
  review('build', 'AC1 RED expected 90 but got 100. GREEN after applying 10%.');
  review('review', 'Verified AC1.');
  review('pr', '# Apply order discount\nAC1 verified locally.');
  git('add', '.');
  git('commit', '-qm', 'Reviewed change');
  // Refused before the first question to the server.
  assert.throws(() => call(['publish', id, 'github', '--confirm']), /does not deliver to acme\/shop\. Nothing was sent/);
});

void test('losing the local comparison restores full review and preserves open blockers', (t) => {
  const { run, doc, submit, forgetSession } = fixture(t);
  doc('idea', 'Apply a discount on every retry.');
  const task = run('idea', 'spawn');
  const blocker = {
    id: 'I1',
    severity: 'blocker',
    priority: 'P1',
    where: 'IDEA.md',
    evidence: 'Retries would discount the same order twice.',
    fix: 'Apply the discount once per order.',
  };
  for (const priority of ['P0', 'P1']) {
    const nit = { ...blocker, priority, severity: 'nit' };
    assert.throws(() => submit(task, { findings: [nit] }), /severity\/priority/);
  }
  submit(task, { verdict: 'CHANGES', findings: [blocker] });
  doc('idea', 'Apply a discount once per order, including retries.');
  const revised = run('idea', 'spawn');
  assert.equal(revised.scope, 'delta');
  forgetSession('idea');
  assert.throws(() => submit(revised, { resolved: ['I1'] }), /Use run/);
  const full = run('idea', 'spawn');
  assert.equal(full.ticket, revised.ticket);
  assert.equal(full.scope, 'full');
  assert.deepEqual(full.open, ['I1']);
  const downgrade = { ...blocker, priority: 'P2', severity: 'should' };
  assert.throws(() => submit(full, { verdict: 'CHANGES', findings: [downgrade] }), /Downgrades/);
  submit(full, { resolved: ['I1'] });
  run('refine', 'author');
});

void test('two distinct chat approvals bind the reviewed versions, then build, review and PR run locally', (t) => {
  const { ci, call, git, write, run, doc, approve, submit, review, forgetSession } = fixture(t);
  review('idea', 'Percentage discounts for orders.');
  review('refine', 'Only a fixed 10% discount. No coupons.');
  review('spec', 'AC1 Apply the discount once.');
  const stale = run('spec', 'wait-for-user');
  assert.throws(() => submit(stale), /Wrong role/);
  assert.throws(() => call(['approve', id, 'akceptuję specyfikację']), /Stale or missing ticket/);
  assert.throws(() => call(['approve', id, stale.ticket, 'private chat']), /Do not pass the user message/);
  doc('spec', 'AC1 For an amount of 100 charge 90.');
  assert.throws(() => approve(stale), /Wrong role|Stale/);
  submit(run('spec', 'spawn'));
  const spec = run('spec', 'wait-for-user');
  assert.notEqual(spec.ticket, stale.ticket);
  assert.throws(() => approve(stale), /Stale/);
  approve(spec);
  run('plan', 'author');
  review('plan', 'T1 AC1 Test the discounted amount before changing it.');
  const plan = run('plan', 'wait-for-user');
  assert.notEqual(plan.ticket, spec.ticket);
  assert.throws(() => approve(spec), /Stale/);
  forgetSession();
  assert.throws(() => approve(plan), /Use run/);
  assert.equal(run('plan', 'wait-for-user').ticket, plan.ticket);
  approve(plan);
  assert.match(run('build', 'author').todo, /^Before the first test read \.agents\/skills\/write-tests\/SKILL\.md\. Write /);
  write('amount.test.mjs', amountTest(90) +
    "import { existsSync } from 'node:fs'; assert.ok(!existsSync('.git/fail-recheck'));\n");
  git('add', 'amount.test.mjs');
  assert.throws(() => call(['prove', id]), /Verification failed/);
  write('amount.ts', 'export const amount = 100 - 10;\n');
  write('debug.log', 'Sample order total: 90\n');
  git('add', 'amount.ts', 'debug.log');
  call(['prove', id]);
  doc('build', 'AC1 RED expected 90 but got 100. GREEN after applying 10%.');
  const extra = {
    id: 'B1',
    severity: 'should',
    priority: 'P2',
    where: 'debug.log',
    evidence: 'Order totals from a local run are staged for publication.',
    fix: 'Drop the debug log.',
  };
  submit(run('build', 'spawn'), { verdict: 'CHANGES', findings: [extra] });
  git('rm', '-f', 'debug.log');
  call(['prove', id]);
  const retry = run('build', 'spawn');
  assert.equal(retry.scope, 'delta');
  const { focus, payload } = JSON.parse(call(['request', id]));
  assert.deepEqual(focus.changed, ['debug.log']);
  assert.deepEqual(focus.removed, ['debug.log']);
  assert.match(focus.delta, /^-Sample order total: 90$/m);
  assert.doesNotMatch(focus.delta, /amount\.ts/);
  assert.deepEqual(payload.files, ['amount.test.mjs', 'amount.ts']);
  assert.match(payload.diff, /\+export const amount = 100 - 10/);
  submit(retry, { resolved: ['B1'] });
  review('review', 'Verified AC1 for the fixed 10% discount.');
  review('pr', '# Apply order discount\nAC1 verified locally.');
  run('ready', 'ready');
  git('add', '.features');
  call(['check', id]);
  // Trigger a failed recheck without changing the staged tree.
  write('.git/fail-recheck', 'fail');
  assert.throws(() => call(['prove', id]), /Verification failed/);
  assert.throws(() => call(['check', id]));
  rmSync(join(git('rev-parse', '--absolute-git-dir'), 'fail-recheck'));
  call(['prove', id]);
  call(['check', id]);
  const base = git('rev-parse', 'main');
  const branch = 'feature/' + id;
  assert.throws(() => ci(branch, base), /CI checkout must be clean/);
  git('commit', '-qm', 'Reviewed change');
  assert.equal(JSON.parse(ci(branch, base)).stage, 'ready');
  assert.throws(() => ci('feature/other', base), /Expected exact base/);
  assert.throws(() => ci(branch, git('rev-parse', 'HEAD')), /Base changed/);
});
