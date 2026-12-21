import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { root } from './files.mjs';

// The Stop hook must not ask for a "fix" of the recorded high-risk RED, and only of that RED.
const source = 'packages/orders/src/price.ts';
const cases = 'packages/orders/tests/tiers.test.ts';
const http = 'tools/db/http.test.mjs';
const silver = 'AC1 silver pays 90';
const gold = 'AC2 gold pays 80';
const baseline = 'export const price = (tier: string) => 100;\n';
const first = "export const price = (tier: string) => (tier === 'silver' ? 90 : 100);\n";
const second = "export const price = (tier: string) => (tier === 'gold' ? 80 : tier === 'silver' ? 90 : 100);\n";
const header = (module) =>
  "import assert from 'node:assert/strict';\nimport test from 'node:test';\nimport { price } from '" + module + "';\n";
const check = (name, tier, amount) => "test('" + name + "', () => assert.equal(price('" + tier + "'), " + amount + '));\n';
const tiers = header('../src/price.ts') + check(silver, 'silver', 90) + check(gold, 'gold', 80);
const httpControl = header('../../' + source) + check('regular price over HTTP', 'regular', 100);
const plan = `| AC | Tier | List price | Charge |
| --- | --- | --- | --- |
| AC1 | silver | 100 | 90 |
| AC2 | gold | 100 | 80 |

## T1 AC1 Apply silver pricing
## T2 AC2 Apply gold pricing
`;
const evidence = silver + ' RED 100 GREEN 90. ' + gold + ' RED 100 GREEN 80.';
// Default high risk binds each task to a failing HTTP test, titled with a scenario ID as the skill asks.
const proofPlan = (one, two) =>
  plan.replace('pricing\n## T2', 'pricing\nProof T1 http | ' + one + '\n## T2') + 'Proof T2 http | ' + two + '\n';
const checks = ['policy', 'graph', 'skills', 'types', 'flow', 'routes', 'cards', 'lint', 'dead', 'duplicates'];

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'stop red '));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const env = { ...process.env, CLAUDE_PROJECT_DIR: cwd, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
  for (const name of ['NODE_TEST_CONTEXT', 'GIT_INDEX_FILE', 'GIT_DIR', 'GIT_WORK_TREE', 'GIT_PREFIX']) {
    delete env[name];
  }
  const options = { cwd, env, encoding: 'utf8', stdio: 'pipe', timeout: 30_000 };
  const git = (...args) => execFileSync('git', args, options).trim();
  const write = (file, value) => writeFileSync(join(cwd, file), value);
  const stage = (file, value) => {
    write(file, value);
    git('add', '--', file);
  };
  const cli = (args, input = '') => execFileSync(process.execPath, ['tools/delivery/cli.mjs', ...args], { ...options, input });
  const fail = (name, on = true) => (on ? write('.git/fail-' + name, '') : rmSync(join(cwd, '.git/fail-' + name)));

  // Run the Stop command exactly as each client configures it, within its configured timeout.
  function stop(client = 'claude') {
    const file = client === 'claude' ? '.claude/settings.json' : '.' + client + '/hooks.json';
    const hooks = JSON.parse(readFileSync(join(root, file), 'utf8')).hooks;
    const hook = client === 'cursor' ? hooks.stop[0] : hooks.Stop[0].hooks[0];
    const input = client === 'cursor' ? { status: 'completed', loop_count: 0 } : { stop_hook_active: false };
    const result = spawnSync('sh', ['-c', hook.command], {
      ...options, input: JSON.stringify({ cwd, ...input }), timeout: hook.timeout * 1000,
    });
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  }
  // The edit guard's reason for a production edit, or undefined when allowed.
  function guard(file) {
    const hook = JSON.parse(readFileSync(join(root, '.claude/settings.json'), 'utf8')).hooks.PreToolUse[0].hooks[0];
    const input = JSON.stringify({ cwd, tool_name: 'Edit', tool_input: { file_path: file } });
    const result = spawnSync('sh', ['-c', hook.command], { ...options, input });
    return JSON.parse(result.stdout).hookSpecificOutput?.permissionDecisionReason;
  }
  // The titles the in-hook card rerun reports without a scenario row, or 'error' for any other card error.
  const unmapped = (titles) => write('.git/unmapped', JSON.stringify(titles));
  // Main moves by an unrelated commit and a session brings it in: stash, rebase, pop, stage the tests again.
  let upstream = 0;
  function advance(...tests) {
    const branch = git('branch', '--show-current');
    git('stash', 'push', '-q', '--include-untracked');
    git('switch', '-q', 'main');
    stage('README.md', 'Upstream change ' + ++upstream + '.\n');
    git('commit', '-qm', 'Upstream change');
    git('switch', '-q', branch);
    git('rebase', '-q', 'main');
    git('stash', 'pop', '-q');
    if (tests.length) {
      git('add', '--', ...tests);
    }
  }

  // Walk a feature to an approved PLAN with simulated reviews and chat approvals.
  function approvePlan(id, risk = [], planText = plan) {
    cli(['new', id, ...risk]);
    const folder = '.features/' + id + '/';
    for (const [step, body] of [
      ['idea', 'Member prices.'],
      ['refine', 'Price silver and gold tiers only.'],
      ['spec', 'AC1 Silver pays 90. AC2 Gold pays 80. Regular price is 100.'],
      ['plan', planText],
    ]) {
      write(folder + step.toUpperCase() + '.md', body);
      review(id);
      if (step === 'spec' || step === 'plan') {
        const task = JSON.parse(cli(['run', id]));
        cli(['approve', id, task.ticket]);
      }
    }
    write(folder + 'CASES.md', evidence);
  }
  function review(id, findings = []) {
    const task = JSON.parse(cli(['run', id]));
    assert.equal(task.action, 'spawn');
    const verdict = findings.length ? 'CHANGES' : 'APPROVE';
    const answer = { stage: task.stage, verdict, summary: 'Simulated review.', findings, resolved: task.open };
    cli(['submit', id, task.ticket, '-'], JSON.stringify(answer));
  }

  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Stop hook test');
  git('config', 'user.email', 'test@example.invalid');
  for (const dir of ['packages/orders/src', 'packages/orders/tests', 'tools/db', 'tools/hooks', 'tools/harness', 'tools/flow', 'tools/context']) {
    mkdirSync(join(cwd, dir), { recursive: true });
  }
  cpSync(join(root, 'tools/delivery'), join(cwd, 'tools/delivery'), { recursive: true });
  for (const path of ['tools/hooks/files.mjs', 'tools/hooks/run.mjs', 'tools/hooks/factory.mjs', 'tools/harness/run.mjs']) {
    cpSync(join(root, path), join(cwd, path));
  }
  // check:agent is the real runner. Every check but the tests can be switched to fail.
  write('fail.mjs', "import { existsSync } from 'node:fs';\n" +
    "if (existsSync('.git/fail-' + process.argv[2])) { console.error('ARCH-001'); process.exitCode = 1; }\n");
  // The real card check needs the whole starter (tools/context/card.test.mjs covers it). The hook's rerun reads this.
  write('tools/flow/analyze.ts', 'export const analyze = () => [];\n');
  write('tools/context/operation.mjs', "import { readFileSync } from 'node:fs';\n" +
    "export function unmappedTitles() {\n  const text = readFileSync('.git/unmapped', 'utf8');\n" +
    "  if (text === '\"error\"') throw new Error('[MAP] Partial flow for POST /orders.');\n  return JSON.parse(text);\n}\n");
  const scripts = Object.fromEntries(checks.map((name) => ['check:' + name, 'node fail.mjs ' + name]));
  write('package.json', JSON.stringify({
    type: 'module',
    scripts: {
      ...scripts,
      'check:agent': 'node tools/harness/run.mjs',
      'check:fast': 'node --check ' + http,
      build: 'node --check ' + source,
      test: "node --test 'packages/**/*.test.ts'",
      'test:http': 'node --test ' + http,
    },
  }));
  write('pnpm-workspace.yaml', 'verifyDepsBeforeRun: false\n');
  write('.gitignore', 'node_modules\n');
  write(source, baseline);
  write('packages/orders/tests/price.test.ts', header('../src/price.ts') + check('regular price', 'regular', 100));
  write(http, httpControl);
  git('add', '.');
  git('commit', '-qm', 'Baseline');
  return { advance, approvePlan, cli, cwd, fail, git, guard, review, stage, stop, unmapped, write };
}

const reason = (result) => result.reason ?? result.followup_message;
function blocks(result, ...patterns) {
  assert.equal(result.decision, 'block');
  assert.doesNotMatch(result.reason, /Fix only issues caused by your task/);
  assert.match(result.reason, /Never weaken or delete acceptance tests of member-prices/);
  assert.match(result.reason, /pnpm factory red member-prices and pnpm factory run member-prices/);
  for (const pattern of patterns) {
    assert.match(result.reason, pattern);
  }
}
// The recorded RED of the main test fails 2 unit and 2 HTTP assertions. The hook reruns both halves.
function ends(result, next, count = 4) {
  assert.deepEqual(Object.keys(result), ['systemMessage']);
  assert.match(result.systemMessage, new RegExp('Only the recorded RED of member-prices fails: the same ' + count + ' failing'));
  assert.match(result.systemMessage, next);
}

void test('Stop lets a high-risk turn end on exactly the recorded RED and on nothing else', (t) => {
  const { approvePlan, cli, cwd, fail, git, review, stage, stop, write } = fixture(t);
  const id = 'member-prices';
  const folder = join(cwd, '.features', id);
  approvePlan(id, ['high', 'legacy']);

  // Tests staged, RED not recorded: no evidence, so ask for the RED record, never for a fix.
  stage(cases, tiers);
  stage(http, httpControl + check(silver, 'silver', 90) + check(gold, 'gold', 80));
  blocks(stop(), /Next factory step: Stage only the acceptance tests and run pnpm factory red member-prices\./);

  // RED recorded, CASES review pending: every configured client lets the turn end.
  cli(['red', id]);
  ends(stop(), /pnpm factory run member-prices \(cases review\)/);
  ends(stop('codex'), /cases review/);
  assert.deepEqual(stop('cursor'), {});

  // Other failing checks still block, whether or not the tests ran.
  const others = (...names) => {
    for (const name of names) {
      fail(name);
      blocks(stop(), /ARCH-001/);
      fail(name, false);
    }
  };
  others('lint', 'types', 'policy');
  // An additional failing test is not the recorded RED. The RED is stale until recorded again.
  stage(cases, tiers + check('AC1 trial pays 70', 'trial', 70));
  blocks(stop(), /Stage only the acceptance tests and run pnpm factory red/);
  stage(cases, tiers);
  ends(stop(), /cases review/);
  // A hand-edited RED digest does not match the rerun.
  const red = readFileSync(join(folder, 'red.json'), 'utf8');
  const { digest } = JSON.parse(red).unit;
  writeFileSync(join(folder, 'red.json'), red.replace(digest, 'f'.repeat(64)));
  blocks(stop(), /cases review/);
  writeFileSync(join(folder, 'red.json'), red);

  // Review returned CHANGES: the RED is still the recorded one, the next step is the findings.
  const finding = { id: 'B1', severity: 'blocker', where: cases, evidence: 'No retry case.', fix: 'Add one.' };
  review(id, [finding]);
  ends(stop(), /Next factory step: Resolve the findings or give evidence in CASES.reply.md/);
  others('graph');
  write('.features/' + id + '/CASES.reply.md', 'Retries are out of scope in SPEC.');
  review(id);

  // CASES approved, no slice yet: still exactly the recorded RED.
  ends(stop(), /pnpm factory slice member-prices T1/);
  others('dead');
  // A recorded RED test failing with an error instead of its assertion is not the RED.
  stage(source, "export const price = (tier: string) => { if (tier === 'silver') throw new TypeError('x'); return 100; };\n");
  blocks(stop(), /pnpm factory slice member-prices T1/);
  stage(source, baseline);
  // A failing test outside the acceptance-test locations is not the RED.
  const outside = 'packages/orders/src/extra.test.ts';
  stage(outside, header('./price.ts') + check('extra', 'regular', 90));
  blocks(stop());
  git('rm', '-q', '-f', '--', outside);
  ends(stop(), /factory slice member-prices T1/);

  // Build in progress: the next slice is the work, so continue once without touching the tests.
  stage(source, first);
  cli(['slice', id, 'T1', 'http', silver]);
  blocks(stop(), /Next factory step: Stage the vertical change\. Run pnpm factory slice member-prices T2/);

  // All slices green: nothing fails.
  stage(source, second);
  cli(['slice', id, 'T2', 'http', gold]);
  assert.deepEqual(stop(), {});
});

void test('Stop keeps asking for a repair outside high risk and for RED copied from another feature', (t) => {
  const { approvePlan, cli, cwd, git, stage, stop } = fixture(t);
  const repair = /Fix only issues caused by your task/;
  // No feature at all.
  stage(cases, tiers);
  assert.match(reason(stop()), repair);
  assert.match(reason(stop('cursor')), repair);
  git('rm', '-q', '-f', '--', cases);

  // RED of another feature with the same tests and base.
  approvePlan('other-prices', ['high', 'legacy']);
  stage(cases, tiers);
  cli(['red', 'other-prices']);
  const copied = readFileSync(join(cwd, '.features/other-prices/red.json'));
  git('reset', '-q', '--hard');
  git('switch', '-q', 'main');
  git('branch', '-q', '-D', 'feature/other-prices');
  rmSync(join(cwd, '.features'), { recursive: true });
  approvePlan('member-prices', ['high', 'legacy']);
  stage(cases, tiers);
  cli(['red', 'member-prices']);
  writeFileSync(join(cwd, '.features/member-prices/red.json'), copied);
  blocks(stop(), /Stage only the acceptance tests and run pnpm factory red member-prices/);
  git('reset', '-q', '--hard');
  git('switch', '-q', 'main');
  rmSync(join(cwd, '.features'), { recursive: true });

  // The same failing tests on a standard feature.
  approvePlan('plain-prices');
  stage(cases, tiers);
  const result = stop();
  assert.equal(result.decision, 'block');
  assert.match(result.reason, repair);
  assert.equal(result.systemMessage, undefined);
});

void test('after main moved in, Stop and the edit guard name the rebase before any other step', (t) => {
  const { advance, approvePlan, cli, cwd, fail, git, guard, stage, stop } = fixture(t);
  const id = 'member-prices';
  approvePlan(id, ['high', 'legacy']);
  stage(cases, tiers);
  cli(['red', id]);
  ends(stop(), /cases review/, 2);

  // Factory commands refuse until the rebase, so the hook names it, never a fix or the generic repair.
  advance(cases);
  const rebase = /Main moved into this branch after its recorded base\. .*Next factory step: pnpm factory rebase member-prices\./;
  blocks(stop(), rebase);
  fail('lint');
  blocks(stop(), /ARCH-001/, rebase);
  fail('lint', false);
  assert.match(guard(source), /^\[FACTORY\] Main moved into this branch after its recorded base\. Run pnpm factory rebase member-prices/);

  // After the rebase the RED is stale. A new RED on the new base lets the turn end again.
  cli(['rebase', id]);
  blocks(stop(), /no current RED\. .*Next factory step: Stage only the acceptance tests and run pnpm factory red member-prices\./);
  cli(['red', id]);
  ends(stop(), /cases review/, 2);
  stage('packages/orders/tests/extra.test.ts', header('../src/price.ts') + check('extra', 'regular', 90));
  blocks(stop(), /Stage only the acceptance tests and run pnpm factory red/);

  // A standard feature in that state is told the same step, whether or not a check fails.
  git('reset', '-q', '--hard');
  git('switch', '-q', 'main');
  rmSync(join(cwd, '.features'), { recursive: true });
  approvePlan('plain-prices');
  advance();
  for (const lead of [/^\[FACTORY\] /, /^Verification failed\. Run pnpm check:agent/]) {
    const text = reason(stop());
    assert.match(text, lead);
    assert.match(text, /Main moved into this branch after its recorded base\. Next factory step: pnpm factory rebase plain-prices\./);
    assert.doesNotMatch(text, /Fix only issues caused by your task|Never weaken/);
    stage(cases, tiers);
  }
});

void test('Stop lets a turn end on an ID-titled HTTP RED under review and its missing card rows, and on nothing else', (t) => {
  const { approvePlan, cli, cwd, fail, review, stage, stop, unmapped } = fixture(t);
  const id = 'member-prices';
  const [one, two] = ['ORD-91 silver pays 90 over HTTP', 'ORD-92 gold pays 80 over HTTP'];
  approvePlan(id, ['high'], proofPlan(one, two));
  const tests = httpControl + check(one, 'silver', 90) + check(two, 'gold', 80);
  stage(http, tests);
  // No check runs the staged HTTP tests, so without a RED the hook asks for it.
  blocks(stop(), /^\[FACTORY\] The CASES stage of member-prices has no current RED\./, /run pnpm factory red member-prices\./);
  cli(['red', id]);
  ends(stop(), /cases review/, 2);

  // check:cards fails only because the recorded proofs have no scenario row yet. BUILD adds it.
  fail('cards');
  unmapped([one, two]);
  ends(stop(), /cases review/, 2);
  ends(stop('codex'), /cases review/, 2);
  unmapped([two]);
  ends(stop(), /cases review/, 2);
  // Any other unmapped title, card error or failing check still blocks.
  for (const other of [[one, 'ORD-93 a control without a row'], 'error', []]) {
    unmapped(other);
    blocks(stop(), /cases review/);
  }
  unmapped([one, two]);
  fail('lint');
  blocks(stop(), /ARCH-001/);
  fail('lint', false);
  // A hand-edited HTTP digest does not match the rerun, with or without the card complaint.
  const path = join(cwd, '.features', id, 'red.json');
  const red = readFileSync(path, 'utf8');
  writeFileSync(path, red.replace(JSON.parse(red).http.digest, 'f'.repeat(64)));
  blocks(stop(), /cases review/);
  fail('cards', false);
  blocks(stop(), /^\[FACTORY\] pnpm test:http does not fail exactly as red\.json of member-prices records\./);
  writeFileSync(path, red);
  ends(stop(), /cases review/, 2);

  // After CASES APPROVE the row may be written, so the same complaint blocks with the next slice.
  review(id);
  fail('cards');
  blocks(stop(), /Next factory step: Stage the vertical change\. Run pnpm factory slice member-prices T1 http/);
});

void test('Stop verifies an HTTP RED that check:agent never runs: stale after main moved and with an extra assertion', (t) => {
  const { advance, approvePlan, cli, stage, stop, write } = fixture(t);
  const id = 'member-prices';
  const [one, two] = ['silver pays 90 over HTTP', 'gold pays 80 over HTTP'];
  approvePlan(id, ['high'], proofPlan(one, two));
  const tests = httpControl + check(one, 'silver', 90) + check(two, 'gold', 80);
  stage(http, tests);
  cli(['red', id]);
  ends(stop(), /cases review/, 2);
  advance(http);
  blocks(stop(), /^\[FACTORY\] Main moved into this branch .*pnpm factory rebase member-prices\./);
  cli(['rebase', id]);
  blocks(stop(), /^\[FACTORY\] The CASES stage of member-prices has no current RED\./, /run pnpm factory red member-prices\./);
  cli(['red', id]);
  ends(stop(), /cases review/, 2);
  // An additional failing HTTP assertion, unstaged or staged, is not the recorded RED.
  const extra = tests + check('unrelated HTTP assertion', 'regular', 1);
  write(http, extra);
  blocks(stop(), /no current RED/);
  stage(http, extra);
  blocks(stop(), /no current RED/);
  stage(http, tests);
  ends(stop(), /cases review/, 2);
});
