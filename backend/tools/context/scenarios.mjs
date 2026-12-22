// Runs the given node:test files once and requires every card scenario ID to pass exactly once.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { analyze } from '../flow/analyze.ts';
import { operationCard, unprovenScenarios } from './operation.mjs';

const files = process.argv.slice(2);
const gates = '--test-reporter=' + new URL('../delivery/gates.mjs?node', import.meta.url).href;
// baselineRed changes checkout. Recognize a request for JSON from either checkout,
// but always load the reporter located next to this runner.
const factory = /^--test-reporter=file:\/\/\/\S+\/tools\/delivery\/gates\.mjs\?node$/u.test(
  process.env.NODE_OPTIONS ?? '',
);
// A RED run consumes the raw report. It may fail by design, but a green run always checks the cards.
if (factory) {
  delete process.env.NODE_OPTIONS;
} else if (/--test-reporter/.test(process.env.NODE_OPTIONS ?? '')) {
  throw new Error('[MAP] Run test:http without a custom NODE_OPTIONS test reporter.');
}
const dir = mkdtempSync(join(tmpdir(), 'http-scenarios-'));
try {
  const out = join(dir, 'report.json');
  const args = factory ? [] : ['--test-reporter=spec', '--test-reporter-destination=stdout'];
  const run = spawnSync(process.execPath, [
    ...process.execArgv, '--test', ...args, gates, '--test-reporter-destination=' + out, ...files,
  ], { stdio: 'inherit' });
  if (run.error) {
    throw run.error;
  }
  const raw = readFileSync(out, 'utf8');
  if (factory) {
    process.stdout.write(raw);
  }
  if (run.status !== 0) {
    process.exitCode = run.status ?? 1;
  } else {
    const ids = analyze().flatMap((flow) => operationCard(flow).ids);
    const { cases } = JSON.parse(raw);
    const missing = unprovenScenarios(ids, cases);
    const skipped = cases.filter((c) => c.skipped).map((c) => c.file + ':' + c.line + ' ' + c.name);
    if (skipped.length) {
      process.stderr.write('[MAP] Skipped or todo HTTP tests prove nothing. Run or delete them:\n' + skipped.join('\n') + '\n');
      process.exitCode = 1;
    }
    if (missing.length) {
      process.stderr.write(
        '[MAP] Scenario IDs from docs/features did not pass exactly once in tools/db/http.test.mjs: ' +
          missing.join(', ') + '. Register and run each listed test.\n',
      );
      process.exitCode = 1;
    } else if (!factory && !skipped.length) {
      process.stdout.write('PASS ' + ids.length + ' scenario IDs passed exactly once.\n');
    }
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
