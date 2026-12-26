import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { digest, ensure } from './protocol.mjs';

const httpFile = 'tools/db/http.test.mjs';
export const isCasePath = (path) =>
  typeof path === 'string' &&
  (path === httpFile ||
    /^packages\/[a-z][a-z0-9_]{0,62}\/tests\/(?:[\w-][\w.-]*\/)*[\w-][\w.-]*\.test\.ts$/.test(path));
// Prose a pull request may change without a feature (docs/factory-loop.md). Never scenario cards,
// docs/addy, agent instructions, tooling, configuration or product.
export const isProseDoc = (path) =>
  typeof path === 'string' && /^(?:README|docs\/[\w-][\w.-]*)\.md$/.test(path);

// Keep this reporter local to the outer test runner. HTTP negative controls
// launch their own node:test processes with a separate assertion reporter.
const reporter = '--test-reporter=' + new URL('?node', import.meta.url).href;
const vitestReporter = '--reporter=' + import.meta.filename;
if (import.meta.url.endsWith('?node') && process.env.NODE_OPTIONS === reporter) {
  delete process.env.NODE_OPTIONS;
}

// Files finish in varying order. A stable order makes the report digest repeatable, so the
// Stop hook can compare a rerun with red.json.
const byFile = (a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0);

// Report actual test events only. An empty file gets an implicit pass in
// node:test under its own path, even when the name filter matched no tests.
// Older releases of Node 24 send neither the entry file nor the parent of a test, but a parent always comes right
// after its last subtest.
async function* nodeReport(events) {
  const cases = [];
  let depth = 0;
  for await (const { type, data } of events) {
    if (type === 'test:summary' && !data.file) {
      yield JSON.stringify({ cases: cases.sort(byFile), success: data.success, cancelled: data.counts.cancelled });
    }
    if (!['test:pass', 'test:fail'].includes(type)) {
      continue;
    }
    const isParent = depth > data.nesting;
    depth = data.nesting;
    if (type === 'test:pass' && resolve(data.name) === data.file) {
      continue;
    }
    const error = data.details.error;
    if (error?.failureType === 'subtestsFailed') {
      continue;
    }
    if (!error && (data.details.type === 'suite' || isParent)) {
      continue;
    }
    cases.push({
      name: data.name,
      file: relative(process.cwd(), data.file).replaceAll('\\', '/'),
      line: data.line,
      column: data.column,
      skipped: Object.hasOwn(data, 'skip') || Object.hasOwn(data, 'todo'),
      failed: type === 'test:fail',
      assertion: error?.failureType === 'testCodeFailure' && error.cause?.code === 'ERR_ASSERTION',
    });
  }
}

// Vitest's JSON reporter does not expose unhandled errors alongside failed
// assertions. Collect both from the runner before accepting a RED.
class VitestReport {
  onTestRunEnd(modules, unhandled, reason) {
    let cancelled = reason === 'interrupted' || unhandled.length > 0;
    const cases = [];
    for (const file of modules) {
      if ([file, ...file.children.allSuites()].some((suite) => suite.errors().length)) {
        cancelled = true;
      }
      for (const test of file.children.allTests()) {
        const { state, errors = [] } = test.result();
        cases.push({
          name: test.fullName,
          file: file.relativeModuleId,
          skipped: test.options.fails || !['passed', 'failed'].includes(state),
          failed: state === 'failed',
          assertion: errors.length > 0 && errors.every((error) =>
            error.name === 'AssertionError' || error.code === 'ERR_ASSERTION' ||
            (/^promise resolved .* instead of rejecting$/.test(error.message) &&
              error.stack?.includes('at _Assertion.'))),
        });
      }
    }
    process.stdout.write(JSON.stringify({ cases: cases.sort(byFile), success: reason === 'passed', cancelled }));
  }
}

export default import.meta.url.endsWith('?node') ? nodeReport : VitestReport;

function execute(args, options = '', timeout = 180_000) {
  const env = { ...process.env, NO_COLOR: '1', NODE_OPTIONS: options };
  delete env.NODE_TEST_CONTEXT;
  delete env.FORCE_COLOR;
  return spawnSync(process.execPath, args, {
    env, encoding: 'utf8', timeout, maxBuffer: 4_000_000,
  });
}

function requirePass(script) {
  const result = execute(['--run', script]);
  ensure(!result.error && result.status === 0, 'Run node --run ' + script + ' and fix errors first.');
}

function title(name) {
  const text = stripVTControlCharacters(name).replaceAll(/\p{C}/gu, ' ');
  if (/(?:password|secret|token|key|bearer|auth|@|:\/\/|[\\/][^\s/]+[\\/])/i.test(text)) {
    return '[redacted]';
  }
  return text.slice(0, 120);
}

export const httpAnchor = (name) => digest([httpFile, name]);

function evidence(result, command, pattern, wrappers = [], proofs = []) {
  const { status: exit, stdout } = result;
  const invalid = 'Invalid runner, setup or infrastructure failure in ' + command + '.';
  ensure(!result.error && (exit === 0 || exit === 1), invalid);
  if (pattern) {
    ensure(exit === 0, 'Slice failed. Run ' + command + ' and fix the selected test.');
  }
  let report;
  try {
    report = JSON.parse(stdout);
  } catch {
    throw new Error(invalid);
  }
  ensure(report?.success === (exit === 0) && !report.cancelled && Array.isArray(report.cases), invalid);
  const { cases } = report;
  const selected = pattern
    ? cases.filter((test) =>
        (proofs.length ? test.name === pattern : test.name.includes(pattern)) && !wrappers.includes(test.name))
    : cases;
  ensure(selected.length && !selected.some((test) => test.skipped),
    pattern ? 'No matching passing test or case skipped.' : invalid);
  const failures = selected.filter((test) => test.failed);
  ensure((exit === 1) === Boolean(failures.length) &&
    failures.every((test) => test.assertion && isCasePath(test.file)),
    invalid);
  for (const name of proofs) {
    const matches = selected.filter((entry) => entry.file === httpFile && entry.name === name);
    ensure(
      matches.length === 1 && matches[0].failed === !pattern,
      'Expected one ' + (pattern ? 'passing' : 'failing') + ' HTTP case from PLAN in ' + httpFile + ': ' + name,
    );
  }
  return {
    command, exit, digest: digest(stdout),
    ...(proofs.length ? { anchors: proofs.map(httpAnchor) } : null),
    passed: selected.length - failures.length,
    failed: failures.length,
    excerpt: failures.slice(0, 4).map((test) => title(test.name)),
  };
}

// The unit half of RED. The Stop hook reruns it to recognise a recorded RED.
export function unitRed(timeout) {
  const vitest = /\bvitest\b/.test(JSON.parse(readFileSync('package.json', 'utf8')).scripts.test);
  const unitRun = vitest
    ? execute(['--run', 'test', '--', vitestReporter], '', timeout)
    : execute(['--run', 'test'], reporter, timeout);
  return evidence(unitRun, 'node --run test');
}

// The HTTP half of RED. The Stop hook reruns it too: pnpm check:agent never runs HTTP tests.
export function httpRed(timeout, proofs = []) {
  return evidence(execute(['--run', 'test:http'], reporter, timeout), 'node --run test:http', undefined, [], proofs);
}

export function runRed(proofs = []) {
  requirePass('build');
  const unit = unitRed();
  const http = httpRed(undefined, proofs);
  ensure(unit.failed + http.failed > 0, 'RED requires a failing assertion.');
  ensure(unit.passed + http.passed > 0, 'RED requires a passing control.');
  return { unit, http };
}

function httpSelection(literal, exact) {
  // A dynamic t.test() is registered only when its enclosing test runs.
  // Allow the enclosing callback, skip unrelated siblings, then require a
  // matching concrete case in the report. Never count the wrapper as proof.
  const source = readFileSync(httpFile, 'utf8');
  const roots = /(?<![\w.])test\(\s*(['"])(.+?)\1\s*,\s*(?:async\s*)?\(?\s*(\w+)\s*\)?\s*=>/g;
  const calls = [...source.matchAll(roots)];
  const wrappers = calls.values()
    .filter((match, i) => source.slice(match.index, calls[i + 1]?.index).includes(match[3] + '.test('))
    .map((match) => match[2]).toArray();
  const args = ['--test', reporter, '--test-name-pattern=' + (exact ? '^' + literal + '$' : literal)];
  if (wrappers.length) {
    const root = '(?:' + wrappers.map(RegExp.escape).join('|') + ')';
    const parents = '^' + root + '$';
    // Node tests skip patterns against both the leaf and its full parent path.
    const leaf = exact ? '(?:' + root + ' )?' + literal + '$' : '.*' + literal;
    args.push(
      '--test-name-pattern=' + parents,
      '--test-skip-pattern=^(?!<root>$|' + parents + '|' + leaf + ').+',
    );
  }
  return { args: [...args, httpFile], wrappers };
}

export function runSlice(suite, pattern, proof) {
  ensure(['unit', 'http'].includes(suite) && typeof pattern === 'string' &&
    pattern.trim() && pattern.length <= 160 && !/\p{C}/u.test(pattern),
    'Select unit or http and a literal test name (1–160 characters).');
  ensure(!proof || (suite === 'http' && pattern === proof), 'Use the exact HTTP test from PLAN: ' + proof);
  requirePass('check:fast');
  requirePass('build');
  const literal = RegExp.escape(pattern);
  const unit = suite === 'unit';
  const { args, wrappers } = unit
    ? { args: ['node_modules/vitest/vitest.mjs', 'run', vitestReporter, '-t', literal] }
    : httpSelection(literal, Boolean(proof));
  const command = unit ? 'vitest run -t' : 'node --test --test-name-pattern';
  return { suite, pattern, ...evidence(execute(args), command, pattern, wrappers, proof ? [proof] : []) };
}
