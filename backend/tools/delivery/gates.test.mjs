import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { isCasePath, runRed, runSlice, unitRed } from './gates.mjs';

const unit = 'packages/orders/tests/price.test.ts';
const http = 'tools/db/http.test.mjs';
const imports = "import test from 'node:test'; import assert from 'node:assert/strict';\n";
const control = "test('baseline', () => assert.equal(100, 100));\n";
const missing = "test('missing discount', () => assert.equal(100, 90));\n";

function fixture(t) {
  const root = process.cwd();
  const cwd = mkdtempSync(join(tmpdir(), 'factory gates '));
  t.after(() => {
    process.chdir(root);
    rmSync(cwd, { force: true, recursive: true });
  });
  process.chdir(cwd);
  mkdirSync('packages/orders/tests', { recursive: true });
  mkdirSync('tools/db', { recursive: true });
  const scripts = {
    build: 'node --check ' + unit,
    'check:fast': 'node --check ' + http,
    test: 'node --test ' + unit,
    'test:http': 'node --test ' + http,
  };
  const configure = (overrides) =>
    writeFileSync('package.json', JSON.stringify({ type: 'module', scripts: { ...scripts, ...overrides } }));
  configure({});
  writeFileSync(unit, imports + control);
  writeFileSync(http, imports + control);
  return { configure, root };
}

void test('CASES accepts only package test files and the HTTP acceptance suite', () => {
  for (const path of [
    unit, http, 'packages/billing/tests/nested/amount.spec.test.ts',
    'packages/tax_rules/tests/vat.test.ts', 'packages/' + 'a'.repeat(63) + '/tests/x.test.ts',
  ]) {
    assert.equal(isCasePath(path), true);
  }
  for (const path of [
    '', null, 'packages/../tests/escape.test.ts', 'packages/orders/tests/../price.test.ts',
    'packages/orders/tests/.test.ts', 'packages/orders/src/price.test.ts',
    'packages/orders/tests/price.ts', 'tools/db/http-negative.test.mjs', http + '\n',
    'packages/tax-rules/tests/vat.test.ts', 'packages/' + 'a'.repeat(64) + '/tests/x.test.ts',
  ]) {
    assert.equal(isCasePath(path), false);
  }
});

void test('HTTP proof requires one exact leaf, even when other leaves have similar names', (t) => {
  fixture(t);
  const name = 'QTE-01 total [1]';
  const leaf = "test('" + name + "', () => assert.equal(100, 90));\n";
  writeFileSync(http, imports + leaf + leaf);
  assert.throws(() => runRed([name]), /one failing HTTP case/);
  writeFileSync(http, imports + leaf.replace(name, name + ' more'));
  assert.throws(() => runRed([name]), /one failing HTTP case/);
  writeFileSync(http, imports + leaf.replace('100, 90', '90, 90') + missing);
  assert.throws(() => runRed([name]), /one failing HTTP case/);
  writeFileSync(http, imports + leaf.replace(name, name + ' more').replace('100, 90', '90, 90'));
  assert.throws(() => runSlice('http', name, name), /No matching passing test/);
  writeFileSync(http, imports + [
    "test('parent [1]', async (t) => {",
    "  await t.test('QTE-01 total [1]', () => assert.equal(90, 90));",
    "  await t.test('QTE-01 total [1] after retry', () => assert.equal(100, 90));",
    "  await t.test('other QTE-01 total [1]', () => assert.equal(100, 90));",
    '});',
  ].join('\n'));
  assert.equal(runSlice('http', name, name).passed, 1);
});

void test('RED needs a passing control and a real assertion with a successful build', (t) => {
  const { configure } = fixture(t);
  assert.throws(runRed, /failing assertion/);
  writeFileSync(http, imports + missing);
  const proof = runRed();
  assert.equal(proof.unit.passed, 1);
  assert.equal(proof.http.failed, 1);
  assert.deepEqual(proof.http.excerpt, ['missing discount']);
  writeFileSync(unit, imports + missing);
  assert.throws(runRed, /passing control/);
  configure({ build: 'node --check missing.ts' });
  assert.throws(runRed, /--run build/);
});

void test('RED refuses mixed assertion and infrastructure errors, runner chatter and empty suites', (t) => {
  const { configure } = fixture(t);
  writeFileSync(http, imports + missing + "test('database', () => { throw new Error('ECONNREFUSED'); });");
  assert.throws(runRed, /infrastructure/);
  writeFileSync(http, imports + missing);
  writeFileSync(unit, '');
  assert.throws(runRed, /infrastructure/);
  configure({ test: 'node fake.mjs' });
  writeFileSync('fake.mjs', "console.log('AssertionError: expected 200, got 400'); process.exitCode = 1;");
  assert.throws(runRed, /runner/);
});

void test('HTTP selects a concrete nested leaf literally despite an unrelated failure', (t) => {
  const { configure } = fixture(t);
  writeFileSync(http, imports + [
    "test('HTTP totals', async (t) => {",
    "  await t.test('stage [1] + fee', () => assert.equal(110, 110));",
    "  await t.test('stage 2', () => assert.equal(100, 90));",
    "  await t.test('deferred', { skip: true }, () => {});",
    "  await t.test('pending', { todo: true }, () => {});",
    '});',
  ].join('\n'));
  const selected = runSlice('http', 'stage [1] + fee');
  assert.equal(selected.passed, 1);
  assert.equal(selected.exit, 0);
  assert.throws(() => runSlice('http', 'stage 2'), /Slice failed/);
  for (const pattern of ['.*', 'deferred', 'pending', 'HTTP totals']) {
    assert.throws(() => runSlice('http', pattern), /No matching passing test/);
  }
  configure({ 'check:fast': 'node --check missing.mjs' });
  assert.throws(() => runSlice('http', 'stage'), /check:fast/);
});

void test('Vitest measures rendered titles, rejects skipped matches and keeps errors out of evidence', (t) => {
  const { configure, root } = fixture(t);
  symlinkSync(join(root, 'node_modules'), 'node_modules', 'junction');
  configure({ test: 'vitest run' });
  writeFileSync('vitest.config.mjs', "export default { test: { include: ['packages/**/*.test.ts'] } };");
  const tests = [
    "import { it, expect } from 'vitest';",
    "it.each([90, 80])('charges [%i]', (n) => expect(n).toBe(90));",
    "it('sensitive /private/data', () => expect('never persist').toBe('absent'));",
    "it('rejects invalid input', async () => { await expect(Promise.resolve(0)).rejects.toThrow(); });",
  ].join('\n');
  writeFileSync(unit, tests);
  const { unit: result } = runRed();
  assert.equal(result.failed, 3);
  assert.equal(result.passed, 1);
  assert.doesNotMatch(JSON.stringify(result), /never persist|private|absent/);
  assert.equal(runSlice('unit', 'charges [90]').passed, 1);
  assert.throws(() => runSlice('unit', 'charges [80]'), /Slice failed/);
  writeFileSync(unit, tests + "\nit('incomplete', async () => { void Promise.reject(new Error('db')); " +
    'await new Promise(setImmediate); });');
  assert.throws(runRed, /infrastructure/);
  writeFileSync(unit, "import { it } from 'vitest'; it.skip('later', () => {});");
  assert.throws(() => runSlice('unit', 'later'), /No matching passing test/);
});

void test('RED evidence has one digest whatever order Vitest runs the files in', (t) => {
  const { configure, root } = fixture(t);
  symlinkSync(join(root, 'node_modules'), 'node_modules', 'junction');
  configure({ test: 'vitest run' });
  for (const name of ['a', 'b', 'c', 'd']) {
    writeFileSync('packages/orders/tests/' + name + '.test.ts',
      "import { it, expect } from 'vitest';\nit('" + name + "', () => expect(1).toBe(1));\n");
  }
  writeFileSync(unit, "import { it, expect } from 'vitest';\nit('missing', () => expect(100).toBe(90));\n");
  // These seeds run the five files in different orders.
  const digests = new Set([1, 2, 3].map((seed) => {
    writeFileSync('vitest.config.mjs', "export default { test: { include: ['packages/**/*.test.ts'], " +
      'sequence: { shuffle: { files: true, tests: false }, seed: ' + seed + ' } } };');
    return unitRed().digest;
  }));
  assert.equal(digests.size, 1);
});

void test('invalid input cannot initiate a slice', () => {
  for (const pattern of [undefined, '  ', 'a'.repeat(161), 'one\ntwo']) {
    assert.throws(() => runSlice('http', pattern), /literal test name/);
  }
  assert.throws(() => runSlice('build', 'charges'), /literal test name/);
});

void test('an empty skip or todo reason is never a successful HTTP proof', (t) => {
  fixture(t);
  const title = 'NEW-01 exact proof';
  for (const kind of ['skip', 'todo']) {
    writeFileSync(http, imports + "test('" + title + "', t => t." + kind + "(''));");
    assert.throws(() => runSlice('http', title, title), /case skipped/);
  }
});
