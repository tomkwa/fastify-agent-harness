// Run from the unpacked distribution with Node 24. Uses only a temporary copy.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const source = resolve(import.meta.dirname, '../modular-harness');
const tmp = mkdtempSync(join(tmpdir(), 'invoice-probe-'));
const cwd = join(tmp, 'project');
const read = file => readFileSync(join(cwd, file), 'utf8');
const write = (file, content) => writeFileSync(join(cwd, file), content);
function command(program, args) {
  execFileSync(program, args, {cwd, stdio: 'pipe', timeout: 240_000});
}
function test(label, expected) {
  const result = spawnSync(process.execPath, ['--run', 'test:http'], {
    cwd, timeout: 180_000, encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' },
  });
  const out = result.stdout + result.stderr;
  const failures = out.match(/(?:ℹ|#) fail (\d+)/u)?.[1];
  const passed = out.match(/(?:ℹ|#) pass (\d+)/u)?.[1];
  assert.equal(result.status, expected, out);
  assert.ok(Number(passed) > 0 && (expected ? Number(failures) > 0 : Number(failures) === 0), out);
  if (expected) {
    assert.match(out, /preserves a conflicting historical invoice at both boundaries/);
    assert.match(out, /Missing expected rejection/);
  }
  console.log(JSON.stringify({ label, exit: result.status, pass: +passed, fail: +failures }));
}
try {
  const manifest = JSON.parse(readFileSync(join(source, '.starter.json'), 'utf8'));
  for (const file of [...manifest.files, '.starter.json']) {
    assert.ok(!file.startsWith('/') && !file.split('/').includes('..'));
    cpSync(join(source, file), join(cwd, file));
  }
  command(process.execPath, ['tools/delivery/setup.mjs']);
  command('pnpm', ['install', ...(process.argv.includes('--offline') ? ['--offline'] : []), '--frozen-lockfile']);
  command('git', ['apply', '--index', join(import.meta.dirname, 'change.patch')]);
  test('corrected implementation and reviewed tests', 0);
  const production = 'packages/orders/src/application/placeOrder.ts';
  const original = read(production);
  const fault = original.replace('  await billing.issue({ orderId, amountCents });', [
    '  try {',
    '    await billing.issue({ orderId, amountCents });',
    '  } catch (error) {',
    "    if (!(retryOnly && error instanceof Error && 'code' in error && error.code === 'INVOICE_AMOUNT_CONFLICT')) {",
    '      throw error;',
    '    }',
    '  }',
  ].join('\n'));
  assert.notEqual(fault, original);
  write(production, fault);
  const file = 'tools/db/http.test.mjs';
  const tests = read(file);
  const from = tests.indexOf("      await t.test('preserves a conflicting historical invoice");
  const until = tests.indexOf("      await t.test('rejects inconsistent billing data on retry'");
  assert.ok(from > 0 && until > from);
  write(file, tests.slice(0, from) + tests.slice(until));
  test('fault injected, without C1', 0);
  write(file, tests);
  test('same fault, with C1', 1);
} finally {
  rmSync(tmp, {recursive:true, force:true});
}
