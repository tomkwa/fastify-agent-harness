import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const id = 'member-prices';
const folder = '.features/' + id + '/';
const source = 'packages/orders/src/price.ts';
const unit = 'packages/orders/tests/price.test.ts';
const http = 'tools/db/http.test.mjs';
const silver = 'AC1 [silver] pays 90';
const gold = 'AC2 [gold] pays 80';
const baseline = 'export const price = (tier: string) => 100;\n';
const first = "export const price = (tier: string) => tier === 'silver' ? 90 : 100;\n";
const second = "export const price = (tier: string) => tier === 'gold' ? 80 : tier === 'silver' ? 90 : 100;\n";
const control = (module) => `import assert from 'node:assert/strict';
import test from 'node:test';
import { price } from '${module}';
test('regular price', () => assert.equal(price('regular'), 100));
`;
const httpControl = control('../../' + source);
const cases = httpControl + `test('${silver}', () => assert.equal(price('silver'), 90));
test('${gold}', () => assert.equal(price('gold'), 80));
`;
const plan = `| AC | Tier | List price | Charge |
| --- | --- | --- | --- |
| AC1 | silver | 100 | 90 |
| AC2 | gold | 100 | 80 |

## T1 AC1 Apply silver pricing
## T2 AC2 Apply gold pricing
`;
const evidence = silver + ' RED 100 GREEN 90. ' + gold + ' RED 100 GREEN 80.';

function fixture(t, ...evidence) {
  const cwd = mkdtempSync(join(tmpdir(), 'high risk factory '));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const options = {
    cwd,
    env: {
      PATH: process.env.PATH,
      HOME: cwd,
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_CONFIG_NOSYSTEM: '1',
      FACTORY_HEAD_REF: 'feature/' + id,
    },
    encoding: 'utf8',
    stdio: 'pipe',
    timeout: 15_000,
  };
  const git = (...args) => execFileSync('git', args, options).trim();
  const read = (file) => readFileSync(join(cwd, file), 'utf8');
  const write = (file, value) => writeFileSync(join(cwd, file), value);
  const invoke = (args, input = '') =>
    execFileSync(process.execPath, ['tools/delivery/cli.mjs', ...args], { ...options, input });
  const call = (command, ...args) => invoke([command, id, ...args]);
  function stage(file, value) {
    write(file, value);
    git('add', '--', file);
  }
  function guard(...paths) {
    const headers = paths.map((path) => '*** Update File: ' + path);
    const command = ['*** Begin Patch', ...headers, '*** End Patch'].join('\n');
    const input = JSON.stringify({ cwd, tool_name: 'apply_patch', tool_input: { command } });
    const result = execFileSync(process.execPath, ['tools/hooks/factory.mjs', 'codex'], { ...options, input });
    return JSON.parse(result).hookSpecificOutput;
  }
  const patch = (...paths) => guard(...paths)?.permissionDecision;
  const why = (...paths) => guard(...paths)?.permissionDecisionReason;
  function run(step, action) {
    const task = JSON.parse(call('run'));
    assert.equal(task.stage, step);
    assert.equal(task.action, action);
    return task;
  }
  function submit({ stage, ticket }) {
    const answer = { stage, verdict: 'APPROVE', summary: 'Checked tier pricing.', findings: [], resolved: [] };
    invoke(['submit', id, ticket, '-'], JSON.stringify(answer));
  }
  function review(step, body) {
    write(folder + step.toUpperCase() + '.md', body);
    submit(run(step, 'spawn'));
    if (step === 'spec' || step === 'plan') {
      call('approve', run(step, 'wait-for-user').ticket);
    }
  }

  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Factory test');
  git('config', 'user.email', 'test@example.invalid');
  for (const dir of ['packages/orders/src', 'packages/orders/tests', 'tools/db']) {
    mkdirSync(join(cwd, dir), { recursive: true });
  }
  // The hook discovers its repository from its own path.
  for (const path of ['delivery', 'hooks/files.mjs', 'hooks/factory.mjs']) {
    cpSync(join(import.meta.dirname, '..', path), join(cwd, 'tools', path), { recursive: true });
  }
  const scripts = {
    build: 'node --check ' + source,
    'check:fast': 'node --check ' + http,
    test: 'node --test ' + unit,
    'test:http': 'node --test ' + http,
    verify: 'node --run check:fast && node --run build && node --run test && node --run test:http',
  };
  write('package.json', JSON.stringify({ type: 'module', scripts }));
  write(source, baseline);
  write(unit, control('../src/price.ts'));
  write(http, httpControl);
  git('add', '.');
  git('commit', '-qm', 'Baseline');
  call('new', 'high', ...evidence);
  return { call, cwd, git, patch, read, review, run, stage, submit, why, write };
}

void test('high risk requires reviewed failing cases and ordered passing slices through CI', (t) => {
  const { call, git, patch, read, review, run, stage, submit, why, write } = fixture(t, 'legacy');
  const slice = (task, name) => call('slice', task, 'http', name);
  review('idea', 'Discounts for members.');
  review('refine', 'Set member prices for silver and gold tiers only.');
  review('spec', 'AC1 Silver pays 90. AC2 Gold pays 80. Regular price is 100.');
  assert.equal(patch(http), 'deny');
  // The guard names what is missing now: the PLAN, not the SPEC that the user already approved.
  assert.match(why(http), /^\[FACTORY\] Product changes wait for the approval of PLAN\. Next factory step: Write \.features\/member-prices\/PLAN\.md\./);
  assert.doesNotMatch(why(http), /SPEC/);
  assert.match(why(folder + 'ledger.json'), /^\[FACTORY\] Only the factory CLI writes feature state\./);
  write(folder + 'PLAN.md', '## T1 AC1 Silver\n## T2 AC2 Gold');
  assert.throws(() => call('run'), /table/i);
  write(folder + 'PLAN.md', plan.replace('T2 AC2', 'T2 AC1'));
  assert.throws(() => call('run'), /AC2|cover/i);
  review('plan', plan);
  run('cases', 'author');
  assert.equal(patch(http), undefined);
  assert.equal(patch(unit), undefined);
  assert.equal(patch(source), 'deny');
  assert.equal(patch(http, source), 'deny');
  const waiting = /^\[FACTORY\] High risk: product code waits for an independent CASES APPROVE\. SPEC and PLAN are already approved\. /;
  assert.match(why(source), waiting);
  assert.match(why(source), /Next factory step: Before the first test read \.agents\/skills\/write-tests\/SKILL\.md\. Write \.features\/member-prices\/CASES\.md\./);
  assert.doesNotMatch(why(source), /require separate reviews/);

  const config = read(folder + 'config.json');
  write(folder + 'config.json', config.replace('high', 'standard'));
  assert.throws(() => call('run'), /history|risk/i);
  write(folder + 'config.json', config);
  write(folder + 'CASES.md', evidence);
  stage(http, cases);
  assert.match(run('cases', 'author').todo, /red/i);
  stage(source, first);
  assert.throws(() => call('red'), /only stage acceptance tests/i);
  stage(source, baseline);
  call('red');
  const stale = run('cases', 'spawn');
  assert.equal(patch(source), 'deny');
  assert.match(why(source), waiting);
  assert.match(why(source), /Next factory step: pnpm factory run member-prices \(cases review\)\./);
  assert.throws(() => call('approve', stale.ticket), /Wrong role/);
  write(folder + 'CASES.md', evidence + ' Keep the regular price unchanged.');
  assert.throws(() => submit(stale), /Stale/);
  const task = run('cases', 'spawn');
  assert.notEqual(task.ticket, stale.ticket);
  const { payload } = JSON.parse(read(task.packet));
  assert.deepEqual(payload.files, [http]);
  assert.equal(payload.red.http.failed, 2);
  assert.equal(payload.red.http.passed, 1);
  assert.match(payload.diff, /price\('silver'\)/);
  submit(task);
  run('build', 'author');
  assert.equal(patch(source), undefined);

  stage(source, first);
  stage(http, cases.replace("price('gold'), 80", "price('gold'), 100"));
  assert.throws(() => slice('T1', silver), /cases|red/i);
  assert.equal(patch(source), 'deny');
  stage(http, cases);
  assert.throws(() => slice('T2', gold), /T1/);
  assert.throws(() => slice('T1', 'AC1.*'), /No matching passing test/);
  assert.throws(() => slice('T1', gold), /Slice failed/);
  slice('T1', silver);
  assert.throws(() => slice('T2', gold), /distinct/i);
  stage(source, second);
  assert.throws(() => call('prove'), /slice.*T2/i);
  slice('T2', gold);

  // Both slices now pass in this checkout. Only a replay on the baseline can observe RED.
  stage(http, cases + "test('unknown tier', () => assert.equal(price('trial'), 100));\n");
  assert.throws(() => call('prove'), /CASES|RED/i);
  const before = git('diff', '--cached');
  call('red');
  assert.equal(read(source), second);
  assert.equal(git('diff', '--cached'), before);
  const revised = run('cases', 'spawn');
  assert.notEqual(revised.ticket, task.ticket);
  const replay = JSON.parse(read(revised.packet)).payload;
  assert.deepEqual(replay.files, [http]);
  assert.equal(replay.red.http.failed, 2);
  assert.equal(replay.red.http.passed, 2);
  submit(revised);
  assert.throws(() => slice('T2', gold), /T1/);
  slice('T1', silver);
  slice('T2', gold);
  assert.equal(git('diff', '--cached'), before);
  call('prove');
  write(folder + 'BUILD.md', evidence);
  const build = run('build', 'spawn');
  const { slices } = JSON.parse(read(build.packet)).payload;
  assert.deepEqual(
    slices.map(({ task, result }) => [task, result.pattern, result.passed]),
    [
      ['T1', silver, 1],
      ['T2', gold, 1],
    ],
  );
  submit(build);
  review('review', 'Verified both tiers and the regular price.');
  review('pr', '# Set member prices\nChecked both tiers and the regular price.');
  run('ready', 'ready');
  git('add', '.features');
  const stages = ['idea', 'refine', 'spec', 'plan', 'cases', 'build', 'review', 'pr'];
  assert.deepEqual(JSON.parse(call('check')).passed, stages);
  git('commit', '-qm', 'Member prices');
  assert.equal(JSON.parse(call('ci', git('rev-parse', 'main'))).stage, 'ready');
  stage(http, httpControl);
  git('commit', '-qm', 'Remove approved cases');
  assert.throws(() => call('ci', git('rev-parse', 'main')), /cases|red/i);
});

void test('PLAN binds the exact failing HTTP leaf to its own slice and rejects stale or swapped evidence', (t) => {
  const { call, read, review, run, stage, submit, write } = fixture(t);
  const proofPlan = plan
    .replace('silver pricing', 'silver pricing\nProof T1 http | ' + silver)
    .replace('gold pricing', 'gold pricing\nProof T2 http | ' + gold);
  review('idea', 'Discounts for members.');
  review('refine', 'Price two member tiers independently.');
  review('spec', 'AC1 Silver pays 90. AC2 Gold pays 80.');
  for (const broken of [
    proofPlan.replace(gold, silver),
    proofPlan.replace('Proof T2', 'Other T2'),
    proofPlan.replace('Proof T1', 'Proof T2'),
    proofPlan.replace('http', 'unit'),
  ]) {
    write(folder + 'PLAN.md', broken);
    assert.throws(() => call('run'), /Proof/);
  }
  // A feature created with Proof evidence cannot fall back to loose matching by losing a row.
  for (const [task, broken] of [
    ['T1', plan],
    ['T1', proofPlan.replace('Proof T1', '**Proof T1**')],
    ['T2', proofPlan.replace('\nProof T2 http | ' + gold, '')],
  ]) {
    write(folder + 'PLAN.md', broken);
    const syntax = 'Under ## ' + task + ' add exactly one plain line: Proof ' + task + ' http | <';
    assert.throws(() => call('run'), (error) => String(error.stderr).includes(syntax));
  }
  review('plan', proofPlan);
  write(folder + 'CASES.md', evidence);
  stage(http, cases.replace(gold, gold + ' later'));
  assert.throws(() => call('red'), /one failing HTTP case from PLAN in tools\/db\/http.test.mjs: AC2 \[gold\] pays 80\n/);
  stage(http, cases.replace("price('gold'), 80", "price('gold'), 100"));
  assert.throws(() => call('red'), /one failing HTTP case/);
  stage(http, cases);
  call('red');
  const red = read(folder + 'red.json');
  const { anchors } = JSON.parse(red).http;
  assert.equal(anchors.length, 2);
  assert.notEqual(anchors[0], anchors[1]);
  write(folder + 'red.json', red.replace(anchors[0], anchors[1]));
  assert.match(run('cases', 'author').todo, /red/i);
  write(folder + 'red.json', red);
  submit(run('cases', 'spawn'));
  stage(source, first);
  for (const [suite, pattern] of [
    ['http', 'regular price'], ['http', 'AC1'], ['unit', silver], ['http', gold],
  ]) {
    assert.throws(() => call('slice', 'T1', suite, pattern), /exact HTTP test/);
  }
  call('slice', 'T1', 'http', silver);
  stage(source, second);
  call('slice', 'T2', 'http', gold);
  const slices = read(folder + 'slices.json');
  assert.deepEqual(JSON.parse(slices).slices.map((s) => s.result.anchors[0]), anchors);
  write(folder + 'slices.json', slices.replace(anchors[1], anchors[0]));
  assert.throws(() => call('run'), /Invalid or out-of-order slice evidence/);
});

void test('after main moves, high risk re-measures RED on the new base and repeats CASES and every slice', (t) => {
  const { call, cwd, git, read, review, run, stage, submit, why, write } = fixture(t, 'legacy');
  const slice = (task, name) => call('slice', task, 'http', name);
  review('idea', 'Discounts for members.');
  review('refine', 'Set member prices for silver and gold tiers only.');
  review('spec', 'AC1 Silver pays 90. AC2 Gold pays 80. Regular price is 100.');
  review('plan', plan);
  write(folder + 'CASES.md', evidence);
  stage(http, cases);
  call('red');
  submit(run('cases', 'spawn'));
  stage(source, first);
  slice('T1', silver);
  stage(source, second);
  slice('T2', gold);
  call('prove');
  review('build', evidence);
  review('review', 'Verified both tiers and the regular price.');
  review('pr', '# Set member prices\nChecked both tiers and the regular price.');
  git('add', '.features');
  git('commit', '-qm', 'Member prices');

  // Another feature lands on main with its own test and metadata.
  git('switch', '-q', 'main');
  mkdirSync(join(cwd, '.features/other'), { recursive: true });
  write('.features/other/config.json', '{}\n');
  write(unit, control('../src/price.ts') + "test('other feature keeps the list price', () => assert.equal(price('x'), 100));\n");
  git('add', '.');
  git('commit', '-qm', 'Other feature');
  const main = git('rev-parse', 'main');
  git('switch', '-q', 'feature/' + id);
  assert.throws(() => call('ci', main), /Base changed\. .*pnpm factory rebase member-prices/);
  git('rebase', '-q', 'main');
  assert.throws(() => call('run'), /Main moved into this branch.*pnpm factory rebase member-prices/);
  assert.match(why(source), /^\[FACTORY\] Main moved into this branch after its recorded base\. Run pnpm factory rebase member-prices,/);
  call('rebase');
  assert.match(why(source), /CASES APPROVE\. .*Next factory step: Stage only the acceptance tests and run pnpm factory red member-prices\./);
  assert.deepEqual(JSON.parse(call('status')).passed, ['idea', 'refine', 'spec', 'plan']);
  assert.match(run('cases', 'author').todo, /red/i);
  assert.throws(() => call('prove'), /CASES|RED/i);
  call('red');
  const task = run('cases', 'spawn');
  assert.equal(task.scope, 'full');
  const { payload } = JSON.parse(read(task.packet));
  assert.deepEqual(payload.files, [http]);
  assert.equal(payload.red.base, main);
  assert.equal(payload.red.replay, true);
  assert.deepEqual([payload.red.unit.failed, payload.red.unit.passed], [0, 2]);
  assert.deepEqual([payload.red.http.failed, payload.red.http.passed], [2, 1]);
  submit(task);
  assert.throws(() => call('prove'), /slice.*T1/i);
  assert.throws(() => slice('T2', gold), /T1/);
  slice('T1', silver);
  slice('T2', gold);
  call('prove');
  for (const step of ['build', 'review', 'pr']) {
    submit(run(step, 'spawn'));
  }
  git('add', '.features');
  assert.equal(JSON.parse(call('check')).stage, 'ready');
  git('commit', '-qm', 'Member prices on the current main');
  assert.equal(JSON.parse(call('ci', main)).stage, 'ready');
});

const gift = 'packages/gifts/src/gift.ts';
const giftTest = 'packages/gifts/tests/gift.test.ts';
const giftCode = "export const free = (kind: string) => kind === 'gift';\n";
const giftSpec = `import assert from 'node:assert/strict';
import test from 'node:test';
import { free } from '../src/gift.ts';
test('a gift is free', () => assert.equal(free('gift'), true));
`;
function approvedCases(t) {
  const all = fixture(t, 'legacy');
  const { call, cwd, review, run, stage, submit, write } = all;
  review('idea', 'Discounts for members.');
  review('refine', 'Set member prices for silver and gold tiers only.');
  review('spec', 'AC1 Silver pays 90. AC2 Gold pays 80. Regular price is 100.');
  review('plan', plan);
  write(folder + 'CASES.md', evidence);
  for (const dir of ['packages/gifts/src', 'packages/gifts/tests', 'packages/orders/tests/gifts']) {
    mkdirSync(join(cwd, dir), { recursive: true });
  }
  stage(http, cases);
  return { ...all, approve: () => { call('red'); submit(run('cases', 'spawn')); } };
}

void test('unit tests of a package that is new here belong to BUILD, every other test stays locked', (t) => {
  const { approve, call, git, read, run, stage, submit, review, write } = approvedCases(t);
  const slice = (task, name) => call('slice', task, 'http', name);
  // Not before the first approval of CASES.
  stage(giftTest, giftSpec);
  assert.throws(() => call('red'), /only stage acceptance tests/i);
  git('rm', '--cached', '-q', giftTest);
  rmSync(join(git('rev-parse', '--show-toplevel'), giftTest));
  approve();
  stage(source, first);
  slice('T1', silver);
  stage(source, second);
  stage(gift, giftCode);
  stage(giftTest, giftSpec);
  slice('T2', gold);
  assert.ok(JSON.parse(call('status')).passed.includes('cases'));
  call('prove');
  write(folder + 'BUILD.md', evidence);
  const { payload } = JSON.parse(read(run('build', 'spawn').packet));
  assert.ok(payload.files.includes(giftTest));
  assert.match(payload.diff, /a gift is free/);
  // A lost record of RED is measured again. It is no reason to fail.
  const red = read(folder + 'red.json');
  rmSync(join(git('rev-parse', '--show-toplevel'), folder + 'red.json'));
  assert.match(JSON.parse(call('status')).todo, /pnpm factory red/);
  write(folder + 'red.json', red);
  // A later change of that test needs a new slice and proof, not a new RED.
  stage(giftTest, giftSpec.replace("free('gift'), true", "free('sold'), false"));
  assert.ok(JSON.parse(call('status')).passed.includes('cases'));
  assert.throws(() => call('prove'), /slice/i);
  // Approved tests, tests of a package on main and tests hidden below them stay locked.
  for (const [file, value] of [
    [http, cases.replace("price('gold'), 80", "price('gold'), 100")],
    [unit, control('../src/price.ts') + "test('more', () => assert.ok(true));\n"],
    ['packages/orders/tests/gifts/gift.test.ts', "import test from 'node:test';\ntest('hidden', () => {});\n"],
  ]) {
    const known = git('ls-files', '--', file);
    const before = known && read(file);
    stage(file, value);
    assert.ok(!JSON.parse(call('status')).passed.includes('cases'), file);
    assert.throws(() => call('prove'), /CASES|RED/i);
    if (known) {
      stage(file, before);
    } else {
      git('rm', '--cached', '-q', file);
      rmSync(join(git('rev-parse', '--show-toplevel'), file));
    }
    assert.ok(JSON.parse(call('status')).passed.includes('cases'), 'restored ' + file);
  }
  // Moving an approved test into the new package removes it from the approved ones.
  git('mv', http, 'packages/gifts/tests/http.test.ts');
  assert.ok(!JSON.parse(call('status')).passed.includes('cases'));
  git('mv', 'packages/gifts/tests/http.test.ts', http);
  slice('T2', gold);
  call('prove');
  submit(run('build', 'spawn'));
  review('review', 'Verified both tiers and the regular price.');
  review('pr', '# Set member prices\nChecked both tiers and the regular price.');
  git('add', '.features');
  git('commit', '-qm', 'Member prices');
  assert.equal(JSON.parse(call('ci', git('rev-parse', 'main'))).stage, 'ready');
});

void test('main may bring the same package meanwhile: its tests are locked, those of the feature go on', (t) => {
  const { approve, call, cwd, git, read, run, stage, submit } = approvedCases(t);
  const slice = (task, name) => call('slice', task, 'http', name);
  approve();
  stage(source, first);
  slice('T1', silver);
  stage(source, second);
  stage(gift, giftCode);
  stage(giftTest, giftSpec);
  slice('T2', gold);
  git('add', '.features');
  git('commit', '-qm', 'Member prices');
  git('switch', '-q', 'main');
  for (const dir of ['src', 'tests']) {
    mkdirSync(join(cwd, 'packages/gifts', dir), { recursive: true });
  }
  const theirs = 'packages/gifts/tests/other.test.ts';
  stage('packages/gifts/src/other.ts', 'export const other = 1;\n');
  stage(theirs, giftSpec.replace('gift.ts', 'other.ts').replace('{ free }', '{ other }').replace("free('gift'), true", 'other, 1'));
  git('commit', '-qm', 'The same package on main');
  git('switch', '-q', 'feature/' + id);
  git('rebase', '-q', 'main');
  call('rebase');
  call('red');
  const task = run('cases', 'spawn');
  assert.deepEqual(JSON.parse(read(task.packet)).payload.files, [http]);
  submit(task);
  slice('T1', silver);
  slice('T2', gold);
  call('prove');
  // The test that came from main may not change without a new RED.
  stage(theirs, read(theirs).replace('other, 1', 'other, other'));
  assert.ok(!JSON.parse(call('status')).passed.includes('cases'));
});

void test('a package that main brings before the first CASES is an ordinary one', (t) => {
  const { call, cwd, git, review, run, stage, submit, write } = fixture(t, 'legacy');
  review('idea', 'Discounts for members.');
  git('add', '.features');
  git('commit', '-qm', 'Idea');
  git('switch', '-q', 'main');
  for (const dir of ['src', 'tests']) {
    mkdirSync(join(cwd, 'packages/gifts', dir), { recursive: true });
  }
  stage(gift, giftCode);
  git('commit', '-qm', 'Gifts on main');
  git('switch', '-q', 'feature/' + id);
  git('rebase', '-q', 'main');
  call('rebase');
  review('refine', 'Set member prices for silver and gold tiers only.');
  review('spec', 'AC1 Silver pays 90. AC2 Gold pays 80. Regular price is 100.');
  review('plan', plan);
  write(folder + 'CASES.md', evidence);
  mkdirSync(join(cwd, 'packages/gifts/tests'), { recursive: true });
  stage(http, cases);
  stage(giftTest, giftSpec);
  call('red');
  submit(run('cases', 'spawn'));
  // It was in CASES, so it is locked.
  stage(giftTest, giftSpec.replace('true', 'false'));
  assert.ok(!JSON.parse(call('status')).passed.includes('cases'));
});
