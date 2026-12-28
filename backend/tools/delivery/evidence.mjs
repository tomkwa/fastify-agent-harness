// High-risk work has a separate, content-bound test review and ordered vertical slices.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { digest, ensure } from './protocol.mjs';
import { git, codeArgs, tree, split, readJSON, save, configOf, file } from './repository.mjs';
import { httpAnchor, isCasePath, runRed, runSlice } from './gates.mjs';

const ids = (text) => [...new Set(text.match(/\bAC[1-9]\d*\b/g) ?? [])];
const cells = (s) =>
  s
    .trim()
    .replaceAll(/^\||\|$/g, '')
    .split('|')
    .map((part) => part.trim());
export function tasksFor(plan, spec, evidence) {
  const criteria = ids(spec);
  const rows = [];
  const lines = plan.split(/\r?\n/);
  for (const [i, line] of lines.entries()) {
    const row = cells(line);
    if (row.length < 4 || !row.every((v) => /^:?-{3,}:?$/.test(v)) || !i) {
      continue;
    }
    if (cells(lines[i - 1]).length !== row.length) {
      continue;
    }
    for (const text of lines.slice(i + 1)) {
      const current = cells(text);
      if (current.length !== row.length || current.some((v) => !v)) {
        break;
      }
      rows.push(...ids(text));
    }
  }
  ensure(
    criteria.every((ac) => rows.includes(ac)),
    'High PLAN needs a decision table covering each AC with at least four columns and --- separators.',
  );
  const headings = [...plan.matchAll(/^##\s+(T\d+)\b([^\n]*)/gm)];
  const covered = new Set();
  for (const [i, [, task, text]] of headings.entries()) {
    const refs = ids(text);
    ensure(
      task === 'T' + (i + 1) && refs.length && refs.every((ac) => criteria.includes(ac)),
      'Use consecutive headings ## T1 AC1 … with real acceptance criteria.',
    );
    for (const ref of refs) {
      covered.add(ref);
    }
  }
  ensure(
    headings.length && criteria.every((ac) => covered.has(ac)),
    'Cover all criteria in vertical task headings, e.g. ## T1 AC1 AC2 …',
  );
  // Old plans did not declare a test per slice; their first Proof row opts in. Features created
  // with evidence "proof" must name a distinct HTTP leaf per task, so no row can be lost to formatting.
  const strict = evidence === 'proof';
  const proofs = [...plan.matchAll(strict ? /^.*\bproof\s+t\d+\b.*$/gim : /^[ \t]*proof\s+t\d+\b[^\n]*/gim)];
  const titles = new Set();
  const tasks = headings.map((heading, i) => {
    const task = heading[1];
    if (!proofs.length && !strict) {
      return { task };
    }
    const end = headings[i + 1]?.index ?? plan.length;
    const rows = proofs.filter((row) => row.index > heading.index && row.index < end);
    const match = rows.length === 1 ? /^Proof (T\d+) http \| (.+)$/.exec(rows[0][0].trim()) : null;
    const proof = match?.[2];
    ensure(
      match?.[1] === task && proof.trim() === proof && proof.length <= 160 &&
        !/\p{C}/u.test(proof) && !titles.has(proof),
      'Under ## ' + task + ' add exactly one plain line: Proof ' + task +
        ' http | <unique exact test title> (1–160 characters, no Markdown).',
    );
    titles.add(proof);
    return { task, proof };
  });
  ensure(!proofs.length || proofs.length === headings.length, 'Use one Proof Tn http | title per task.');
  return tasks;
}

const planTasks = (folder, config) =>
  tasksFor(file(folder + '/PLAN.md'), file(folder + '/SPEC.md'), config.evidence);
const expectedProofs = (folder, config) =>
  planTasks(folder, config).map((entry) => entry.proof).filter(Boolean);

const casesApproved = (folder) =>
  existsSync(folder + '/ledger.json') && readJSON(folder + '/ledger.json').some(({ header: h, answer }) =>
    h.stage === 'cases' && h.kind === 'review' && answer.verdict === 'APPROVE');
// `start` in red.json keeps the base on which CASES was first approved.
const startOf = (folder, config) =>
  (casesApproved(folder) && existsSync(folder + '/red.json') && readJSON(folder + '/red.json').start) || config.base;

// A package missing there cannot compile on the old code, so no RED can be measured for its unit tests.
// They belong to BUILD like the code of that package. Every other acceptance test is locked by CASES,
// also a test of such a package that main brings in meanwhile.
function lockedTests(folder, config) {
  const known = new Set(split(git('ls-tree', '--name-only', '-z', startOf(folder, config), '--', 'packages/')));
  return (path) => {
    const own = /^packages\/[^/]+(?=\/tests\/)/.exec(path)?.[0];
    return isCasePath(path) && (!own || known.has(own) || Boolean(git('ls-tree', config.base, '--', path)));
  };
}

const changed = (base) =>
  split(git('diff', '--cached', '--no-renames', '--name-only', '-z', base, ...codeArgs));
function testPatch(config, locked) {
  const files = changed(config.base).filter(locked);
  if (!files.length) {
    return null;
  }
  const args = ['--', ...files.map((f) => ':(literal)' + f)];
  const diff = git(
    '-c',
    'core.quotePath=true',
    '-c',
    'diff.orderFile=/dev/null',
    'diff',
    '--cached',
    '--src-prefix=a/',
    '--dst-prefix=b/',
    '--no-ext-diff',
    '--no-textconv',
    '--no-renames',
    '--inter-hunk-context=0',
    '--no-color',
    '--diff-algorithm=myers',
    '--no-indent-heuristic',
    '--full-index',
    '-U3',
    config.base,
    ...args,
  );
  ensure(
    diff.length && diff.length <= 180_000 && !diff.includes('Binary files '),
    'Keep the CASES diff small and text-only.',
  );
  return { files, diff };
}

const valid = (row) =>
  row &&
  Number.isInteger(row.passed) &&
  row.passed >= 0 &&
  Number.isInteger(row.failed) &&
  row.failed >= 0 &&
  row.exit === (row.failed ? 1 : 0) &&
  typeof row.command === 'string' &&
  /^[a-f0-9]{64}$/.test(row.digest);

function testsDirty(locked) {
  return ['diff', 'ls-files'].some((cmd) => {
    const flags = cmd === 'diff' ? ['--name-only', '--no-renames'] : ['--others', '--exclude-standard'];
    return split(git(cmd, ...flags, '-z', ...codeArgs)).some(locked);
  });
}

export function caseEvidence(folder, config, parent, prior) {
  const path = folder + '/red.json';
  const redo = { todo: 'Stage only the acceptance tests and run pnpm factory red ' + config.id };
  const locked = lockedTests(folder, config);
  if (!existsSync(path) || testsDirty(locked)) {
    return redo;
  }
  const patch = testPatch(config, locked);
  if (!patch || (!prior && changed(config.base).some((f) => !locked(f)))) {
    return redo;
  }
  if (
    !prior &&
    (git('diff', '--name-only', '-z', ...codeArgs) ||
      git('ls-files', '--others', '--exclude-standard', '-z', ...codeArgs))
  ) {
    return redo;
  }
  const red = readJSON(path);
  const { unit, http } = red;
  const proofs = expectedProofs(folder, config);
  if (
    red.parent !== parent ||
    red.tests !== digest(patch) ||
    red.base !== config.base ||
    !valid(unit) ||
    !valid(http) ||
    (proofs.length && (http.failed < proofs.length ||
      digest(http.anchors ?? []) !== digest(proofs.map(httpAnchor)))) ||
    !(unit.failed + http.failed) ||
    !(unit.passed + http.passed)
  ) {
    return redo;
  }
  return { ...patch, red };
}

// After implementation, redo the red phase on the original code without touching the user's edits.
function baselineRed(base, patch, proofs) {
  const dir = mkdtempSync(join(tmpdir(), 'factory-red-'));
  const cwd = process.cwd();
  try {
    execFileSync('git', ['clone', '--quiet', '--no-checkout', '--no-hardlinks', '--', cwd, dir], {
      stdio: 'pipe',
    });
    process.chdir(dir);
    git('switch', '--detach', base);
    execFileSync('git', ['apply', '--index', '-'], { input: patch, stdio: ['pipe', 'pipe', 'pipe'] });
    if (existsSync('pnpm-lock.yaml')) {
      execFileSync('pnpm', ['install', '--frozen-lockfile'], { timeout: 240_000, stdio: 'pipe' });
    }
    return runRed(proofs);
  } finally {
    process.chdir(cwd);
    rmSync(dir, { recursive: true, force: true });
  }
}

export function recordRed(id, checkpoint) {
  const { config, folder } = configOf(id);
  ensure(
    config.risk === 'high' && checkpoint.stage === 'cases' && checkpoint.passed.includes('plan'),
    'RED requires high risk and an approved PLAN.',
  );
  const before = tree();
  const locked = lockedTests(folder, config);
  const patch = testPatch(config, locked);
  ensure(patch, 'Stage acceptance tests first.');
  for (const path of patch.files) {
    file(path, 400_000);
  }
  const late = changed(config.base).some((p) => !locked(p));
  if (late) {
    ensure(casesApproved(folder), 'Only stage acceptance tests before the first CASES approval.');
  }
  const proofs = expectedProofs(folder, config);
  const result = late ? baselineRed(config.base, patch.diff, proofs) : runRed(proofs);
  ensure(before === tree(), 'Staged inputs changed while measuring RED.');
  save(folder + '/red.json', {
    base: config.base,
    parent: checkpoint.parent,
    start: startOf(folder, config),
    replay: late,
    tests: digest(patch),
    ...result,
  });
}

function readSlices(folder, parent, tasks) {
  const path = folder + '/slices.json';
  if (!existsSync(path)) {
    return [];
  }
  const report = readJSON(path);
  if (report.parent !== parent) {
    return [];
  }
  const { slices } = report;
  const replay = readJSON(folder + '/red.json').replay === true;
  ensure(
    Array.isArray(slices) &&
      slices.length <= tasks.length &&
      slices.every(
        (s, i) =>
          s.task === tasks[i].task &&
          valid(s.result) &&
          (!tasks[i].proof || (
            s.result.suite === 'http' && s.result.pattern === tasks[i].proof &&
            s.result.passed === 1 && s.result.anchors?.length === 1 &&
            s.result.anchors[0] === httpAnchor(tasks[i].proof)
          )) &&
          s.result.exit === 0 &&
          s.result.passed > 0 &&
          ['unit', 'http'].includes(s.result.suite) &&
          s.result.pattern?.trim() &&
          /^[a-f0-9]{64}$/.test(s.tree) &&
          (replay || s.tree !== slices[i - 1]?.tree) &&
          s.previous === digest(i ? slices[i - 1] : parent),
      ),
    'Invalid or out-of-order slice evidence.',
  );
  return slices;
}
const hint = (id, { task, proof }) =>
  'Stage the vertical change. Run pnpm factory slice ' + id + ' ' + task +
  (proof ? ' http with the exact Proof title in PLAN.md.' : ' http|unit "literal test name"');

export function sliceEvidence(folder, config, documents, parent, stage) {
  // Review and PR transitively bind the same immutable BUILD payload through the ledger.
  if (stage !== 'build') {
    return { slices: readJSON(folder + '/slices.json').slices };
  }
  const tasks = tasksFor(documents['PLAN.md'], documents['SPEC.md'], config.evidence);
  const slices = readSlices(folder, parent, tasks);
  if (slices.length !== tasks.length || slices.at(-1)?.tree !== tree()) {
    return { todo: hint(config.id, tasks[slices.length] ?? tasks.at(-1)) };
  }
  return { slices };
}

export function recordSlice(id, checkpoint, task, suite, pattern) {
  const { config, folder } = configOf(id);
  ensure(
    config.risk === 'high' && checkpoint.passed.includes('cases'),
    'High-risk slices require reviewed CASES and current RED evidence.',
  );
  const tasks = planTasks(folder, config);
  const { parent } = checkpoint;
  const slices = readSlices(folder, parent, tasks);
  const next = tasks[slices.length] ?? tasks.at(-1);
  ensure(next.task === task, hint(id, next));
  const before = tree();
  const locked = lockedTests(folder, config);
  ensure(
    changed(config.base).some((p) => !locked(p)),
    'Stage the implementation of this slice first.',
  );
  const replay = readJSON(folder + '/red.json').replay === true;
  ensure(
    (replay && slices.length < tasks.length) || slices.at(-1)?.tree !== before,
    'Stage a distinct change for the next slice.',
  );
  if (slices.length === tasks.length) {
    slices.pop();
  }
  ensure(replay || slices.at(-1)?.tree !== before, 'The final slice must differ from its predecessor.');
  const result = runSlice(suite, pattern, next.proof);
  ensure(before === tree(), 'Staged inputs changed while checking the slice.');
  slices.push({ task, tree: before, previous: digest(slices.at(-1) ?? parent), result });
  save(folder + '/slices.json', { parent, slices });
}

export function requireSlices(id, checkpoint) {
  const { config, folder } = configOf(id);
  ensure(checkpoint.passed.includes('plan'), 'PLAN has not passed yet. Run pnpm factory run first.');
  if (config.risk !== 'high') {
    return;
  }
  ensure(checkpoint.passed.includes('cases'), 'Obtain CASES approval and current RED first.');
  const documents = { 'PLAN.md': file(folder + '/PLAN.md'), 'SPEC.md': file(folder + '/SPEC.md') };
  const evidence = sliceEvidence(folder, config, documents, checkpoint.parent, 'build');
  ensure(!evidence.todo, evidence.todo);
}
