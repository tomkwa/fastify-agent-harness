import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { testSites, unprovenScenarios } from './operation.mjs';

const http = new URL('../db/http.test.mjs', import.meta.url);
// Negative control: silently skip registering the last scenario, as an early return would.
function dropLast(source) {
  const sites = [...source.matchAll(/await t\.test\('([A-Z][A-Z0-9]{1,11}-\d{2,4}) /g)];
  const { index, 1: id } = sites.at(-1);
  return { id, source: source.slice(0, index) + 'return;\n' + source.slice(index) };
}

// A skipped test without a scenario ID: no card misses it.
const addSkipped = (source) => source + "\ntest('unnumbered', { skip: true }, () => {});\n";

const { search } = new URL(import.meta.url);
if (search) {
  const change = search === '?drop' ? (source) => dropLast(source).source : addSkipped;
  registerHooks({
    load(url, context, next) {
      const result = next(url, context);
      return url === http.href ? { ...result, source: change(String(result.source)) } : result;
    },
  });
} else {
  void test('scenario IDs count only a single passing leaf in http.test.mjs', () => {
    const file = 'tools/db/http.test.mjs';
    const sites = testSites(
      ['ORD-01 one', 'ORD-02 twice', 'ORD-03 skipped', 'ORD-04 failed', 'ORD-05 elsewhere',
        'ORD-06 six', 'ORD-07 seven'].map((name) => "t.test('" + name + "', () => {});").join('\n'),
    );
    const pass = (name, extra) => ({
      name, file, line: Number(name.slice(4, 6)), column: 3, failed: false, skipped: false, ...extra,
    });
    const cases = [
      pass('ORD-01 one'),
      pass('ORD-02 twice'),
      pass('ORD-02 twice'),
      pass('ORD-03 skipped', { skipped: true }),
      pass('ORD-04 failed', { failed: true }),
      pass('ORD-05 elsewhere', { file: 'tools/db/http-negative.test.mjs' }),
      pass('ORD-066 prefix only'),
    ];
    assert.deepEqual(unprovenScenarios(['ORD-01'], cases, sites), []);
    for (const bad of [
      [pass('ORD-01 other')],
      [pass('ORD-01 one', { line: 42 })],
      [pass('ORD-01 one', { column: 10 })],
      [pass('ORD-01 one'), pass('ORD-01 other', { skipped: true })],
    ]) {
      assert.deepEqual(unprovenScenarios(['ORD-01'], bad, sites), ['ORD-01']);
    }
    assert.deepEqual(
      unprovenScenarios(['ORD-01', 'ORD-02', 'ORD-03', 'ORD-04', 'ORD-05', 'ORD-06', 'ORD-07'], cases, sites),
      ['ORD-02', 'ORD-03', 'ORD-04', 'ORD-05', 'ORD-06', 'ORD-07'],
    );
  });

  void test('a full HTTP run fails and names a scenario whose test was never registered', () => {
    const { id } = dropLast(readFileSync(http, 'utf8'));
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    delete env.NODE_OPTIONS;
    const result = spawnSync(
      process.execPath,
      ['--import', import.meta.url + '?drop', 'tools/context/scenarios.mjs', fileURLToPath(http)],
      { cwd: fileURLToPath(new URL('../..', import.meta.url)), encoding: 'utf8', env, timeout: 120_000 },
    );
    assert.ifError(result.error);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stdout, /ℹ fail 0/);
    const message = 'did not pass exactly once in tools/db/http.test.mjs: ' + id + '.';
    assert.ok(result.stderr.includes(message), result.stderr);

    // Replayed RED is requested by the caller's CLI from a different checkout.
    env.NODE_OPTIONS = '--test-reporter=file:///other%20checkout/tools/delivery/gates.mjs?node';
    const replay = spawnSync(
      process.execPath,
      ['--import', import.meta.url + '?drop', 'tools/context/scenarios.mjs', fileURLToPath(http)],
      { cwd: fileURLToPath(new URL('../..', import.meta.url)), encoding: 'utf8', env, timeout: 120_000 },
    );
    assert.ifError(replay.error);
    assert.equal(replay.status, 1, replay.stderr);
    assert.equal(JSON.parse(replay.stdout).success, true);
    assert.ok(replay.stderr.includes(message), replay.stderr);
  });

  void test('a full HTTP run fails and names a skipped test even without a scenario ID', () => {
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    delete env.NODE_OPTIONS;
    const result = spawnSync(
      process.execPath,
      ['--import', import.meta.url + '?skip', 'tools/context/scenarios.mjs', fileURLToPath(http)],
      { cwd: fileURLToPath(new URL('../..', import.meta.url)), encoding: 'utf8', env, timeout: 120_000 },
    );
    assert.ifError(result.error);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /Skipped or todo HTTP tests prove nothing[\s\S]*unnumbered/);
  });
}
