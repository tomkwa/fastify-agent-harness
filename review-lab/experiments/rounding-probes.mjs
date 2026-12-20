// From a fresh, disposable unpacked starter (no .git), after pnpm install --frozen-lockfile:
// node ../rounding-probes.mjs ../cap40.patch > ../rounding-results.json
// Only run on trusted input. The original source files are restored on exit.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { stripVTControlCharacters } from 'node:util';

const patch = resolve(process.argv[2] ?? '../cap40.patch');
const unit = 'packages/orders/tests/placeOrder.test.ts';
const http = 'tools/db/http.test.mjs';
const rule = 'packages/orders/src/domain/discountedAmount.ts';
const read = file => readFileSync(file, 'utf8');
assert(!existsSync('.git'), 'Use a disposable unpacked starter.');
const files = [unit, http, 'apps/api/src/app.ts', 'packages/orders/src/domain/validateOrder.ts'];
const affected = execFileSync('git', ['apply', '--numstat', patch], {encoding:'utf8'});
assert.deepEqual(affected.trim().split('\n').map(line => line.split('\t')[2]).sort(), files.sort());
execFileSync('git', ['apply', '--check', patch]);
const saved = new Map([...files, rule].map(file => [file, read(file)]));
const formula = 'return Math.floor((originalAmountCents * (100 - discountPct) + 50) / 100);';
// Only exact half cents with an even whole-cent part differ from half-up.
const mutation = `const scaled = originalAmountCents * (100 - discountPct);
  if (scaled % 200 === 50) return (scaled - 50) / 100;
  ${formula}`;
assert.equal(saved.get(rule).split(formula).length, 2);

function run(name) {
  const cmd = spawnSync(process.execPath, ['--run', name], {
    encoding:'utf8', timeout:120000, env:{...process.env, NO_COLOR:'1'}
  });
  assert.ifError(cmd.error);
  const lines = stripVTControlCharacters(cmd.stdout + '\n' + cmd.stderr)
    .split(/\r?\n/).map(x => x.trim().replace(/ \([.\d]+ms\)$/, ''));
  const evidence = [...new Set(lines.filter(x =>
    /^(Tests\s|ℹ (tests|pass|fail|skipped) |✖ |FAIL |[+\-]\s*"?amountCents"?[:,]|AssertionError|[✔✓] invoices (2|6) cents )/.test(x)))];
  assert(evidence.some(x => /^(Tests\s|ℹ tests )/.test(x)), lines.join('\n'));
  assert([0,1].includes(cmd.status));
  return {exit:cmd.status, evidence};
}

const results = [];
try {
  for (const cap of [50,40]) {
    if (cap === 40) execFileSync('git', ['apply', patch]);
    const tests = new Map([unit,http].map(file => [file, read(file)]));
    for (const added of [false,true]) {
      if (added) for (const [file, source] of tests) {
        const first = cap === 50 ? '[1, 50, 1],' : '[1, 40, 1],';
        assert.equal(source.split(first).length, 2);
        writeFileSync(file, source.replace(first, first + '\n' + (file === unit ? '    ' : '        ') + '[6, 25, 5],'));
      }
      for (const mode of ['half-up','half-even']) {
        const src = saved.get(rule);
        writeFileSync(rule, mode === 'half-up' ? src : src.replace(formula, mutation));
        const row = {cap, added, mode, unit:run('test'), http:run('test:http')};
        console.error(cap, added, mode, row.unit.exit, row.http.exit);
        results.push(row);
      }
    }
    for (const [file,source] of tests) writeFileSync(file,source);
    writeFileSync(rule, saved.get(rule));
  }
} finally {
  for (const [file,source] of saved) writeFileSync(file,source);
  execFileSync(process.execPath,['--run','build'], {stdio:'ignore'});
}
console.log(JSON.stringify({node:process.version, commands:['node --run test','node --run test:http'],
  addedCase:[6,25,5], mutation, results}, null, 2));
