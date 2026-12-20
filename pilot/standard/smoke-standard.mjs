// Test izolowany. Wszystkie decyzje SOL i człowieka to symulacje.
// Uruchom z plikiem ZIP zaufanego startera lub całego pakietu. Wymaga pełnego cache pnpm.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { devNull, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

assert.equal(process.argv.length, 3, 'node smoke-standard.mjs <starter.zip>');
const archive = resolve(process.argv[2]);
const temp = mkdtempSync(join(tmpdir(), 'standard-'));
const env = { ...process.env };
for (const key of Object.keys(env)) {
  if (/^(GIT_|FACTORY_)/.test(key)) delete env[key];
}
Object.assign(env, { GIT_CONFIG_GLOBAL: devNull, GIT_CONFIG_NOSYSTEM: '1' });
try {
  execFileSync('unzip', ['-q', archive, '-d', temp], { env });
  const cwd = [join(temp, 'modular-harness'), join(temp, 'fastify-factory', 'modular-harness')]
    .find(dir => existsSync(join(dir, '.starter.json')));
  assert.ok(cwd && !existsSync(join(cwd, '.git')), 'Oczekiwano czystego startera.');
  const exec = (command, args, input) => execFileSync(command, args, {
    env, cwd, input, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024,
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  const git = (...args) => exec('git', args).trim();
  const id = 'amount-docs';
  const folder = '.features/' + id;
  const cli = (verb, args = [], input) => exec(process.execPath, ['tools/delivery/cli.mjs', verb, id, ...args], input);
  const read = path => readFileSync(join(cwd, path), 'utf8');
  const write = (path, body) => writeFileSync(join(cwd, path), body);
  const artifact = name => JSON.parse(read(folder + '/' + name + '.json'));
  const docs = {
    idea: 'Ułatwić odróżnienie kwot przy wysyłaniu zamówienia z rabatem.',
    refine: 'Doprecyzować jedno zdanie w docs/example.md. Zachować przykłady i kod.',
    spec: 'AC1 W POST /orders amountCents oznacza kwotę przed rabatem w żądaniu i po rabacie w odpowiedzi.',
    plan: 'T1 AC1 Dopisać jednostkę i moment naliczenia rabatu. Sprawdzić przykład 101 → 51 i uruchomić verify.',
    build: 'AC1 RED nie dotyczy korekty tekstu. GREEN potwierdza pełna weryfikacja startera.',
    review: 'AC1 Zmieniło się tylko objaśnienie kwoty żądania. Dla 101 centów i 50% odpowiedź nadal wskazuje 51.',
    pr: '# Wyjaśnij amountCents w żądaniu POST /orders\nUściślenie tekstu dla klientów API. Weryfikacja przez pnpm verify. Bez migracji i zmian zachowania.',
  };
  const stages = Object.keys(docs);
  const checkpoints = ['spec', 'plan'];
  const doc = 'docs/example.md';
  const before = '`amountCents` (cena wyjściowa)';
  const after = '`amountCents` (kwota w centach **przed rabatem**)';

  assert.match(exec(process.execPath, ['tools/delivery/setup.mjs']), /Created a local starter commit/);
  exec('pnpm', ['install', '--offline', '--frozen-lockfile']);
  const base = git('rev-parse', 'main');
  assert.equal(git('remote'), '');
  assert.equal(JSON.parse(cli('new')).base, base);
  assert.equal(artifact('config').risk, 'standard');
  for (const stage of stages) {
    if (stage === 'build') {
      const body = read(doc);
      assert.equal(body.split(before).length, 2);
      assert.ok(body.includes('**po rabacie**') && body.includes('"amountCents":101,"discountPct":50')
        && body.includes('"amountCents":51,"status":"invoiced"'));
      write(doc, body.replace(before, after));
      git('add', doc);
      console.error('STANDARD — prove (pnpm verify)');
      cli('prove');
      const proof = artifact('proof');
      assert.deepEqual([proof.base, proof.command, proof.exit], [base, 'pnpm verify', 0]);
    }
    write(folder + '/' + stage.toUpperCase() + '.md', docs[stage] + '\n');
    const req = JSON.parse(cli('run'));
    assert.deepEqual([req.action, req.stage, req.agent, req.round], ['spawn', stage, 'sol-reviewer', 1]);
    cli('submit', [req.ticket, '-'], JSON.stringify({
      stage, verdict: 'APPROVE', findings: [], resolved: [], summary: 'Symulacja SOL w izolowanym teście STANDARD.',
    }));
    if (checkpoints.includes(stage)) {
      const choice = JSON.parse(cli('run'));
      assert.deepEqual([choice.action, choice.stage, choice.kind], ['wait-for-user', stage, 'decision']);
      cli('approve', [choice.ticket]); // Wyłącznie symulacja w jednorazowym repozytorium.
    }
    console.error('STANDARD — ' + stage + ' OK');
  }
  const ledger = artifact('ledger');
  const byRole = role => ledger.filter(e => e.header.role === role).map(e => e.header.stage);
  assert.deepEqual(byRole('reviewer'), stages);
  assert.deepEqual(byRole('product'), checkpoints);
  assert.equal(ledger.length, 9);
  assert.ok(ledger.every(e => e.answer.verdict === 'APPROVE'));
  const files = readdirSync(join(cwd, folder));
  for (const file of ['CASES.md', 'red.json', 'slices.json']) assert.ok(!files.includes(file));
  const ready = JSON.parse(cli('run'));
  assert.equal(ready.action, 'ready');
  assert.deepEqual(ready.passed, stages);
  git('add', folder);
  const checked = JSON.parse(cli('check'));
  assert.equal(checked.stage, 'ready');
  assert.deepEqual(checked.passed, stages);
  git('-c', 'user.name=Smoke test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'Test STANDARD');
  assert.equal(git('diff', '--name-only', base, 'HEAD', '--', '.', ':(exclude).features/**'), doc);
  assert.equal(git('status', '--porcelain'), '');
  env.FACTORY_HEAD_REF = git('branch', '--show-current');
  const ci = JSON.parse(cli('ci', [base]));
  assert.deepEqual(ci, checked);
  console.log(JSON.stringify({
    scenario: 'STANDARD — doprecyzowanie jednostki i kwoty przed rabatem w żądaniu POST /orders',
    changedOutsideFeature: [doc], before, after,
    node: process.version, pnpm: exec('pnpm', ['--version']).trim(),
    manifestSHA256: JSON.parse(read('.starter.json')).sha256,
    install: 'pnpm install --offline --frozen-lockfile',
    stages: ci.passed, distinctStages: new Set(ci.passed).size,
    simulated: { reviewerApprovals: byRole('reviewer').length, humanApprovals: byRole('product').length,
      humanCheckpoints: byRole('product'), actualReviewers: 0, actualHumanApprovals: 0 },
    ledgerEvents: ledger.length, cases: false, red: false, slices: false,
    prove: { command: artifact('proof').command, exit: artifact('proof').exit },
    run: ready.action, check: checked.stage, localCI: ci.stage, published: false,
  }, null, 2));
} finally {
  rmSync(temp, { recursive: true, force: true });
}
