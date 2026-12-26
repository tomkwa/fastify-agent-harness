import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { git, linter, root, sources } from './files.mjs';

const [, , agent, phase] = process.argv;
const cursor = agent === 'cursor';
const editing = phase === 'edit';

function response(message) {
  if (editing) {
    return cursor
      ? { additional_context: message }
      : {
          hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: message },
        };
  }
  return cursor ? { followup_message: message } : { decision: 'block', reason: message };
}

// Do not inject a free-form compiler log or test output into an automatic continuation prompt.
const repairs = new Map([
  ['ARCH-001', 'Use the public @app/<module> root.'],
  ['ARCH-002', 'Move cross-module coordination to the app orchestrator.'],
  ['ARCH-003', 'Break the cycle by extracting a contract or passing a dependency.'],
  ['ARCH-004', 'Check workspace dependencies and public exports.'],
  ['ARCH-005', 'Extract a port and move I/O into infrastructure.'],
  ['ARCH-006', 'Inject ports from the factory. Share domain rules, keep operation adapters private.'],
  ['ARCH-007', 'Use an existing port for the external dependency.'],
  ['ARCH-008', 'Restore the registered layout and use regular source files.'],
  ['ARCH-009', 'Keep repositories private. Expose a use case through the facade.'],
  ['ARCH-010', 'Open documents in create<Name>. Import only Kysely types in postgres.ts.'],
  ['ARCH-011', 'Replace dynamic module loading with a static ESM import.'],
  ['ARCH-012', 'Inject configuration or I/O from the composition root.'],
  ['ARCH-013', 'Use the projected owner operation with plain request data. Leave construction to app.ts.'],
  ['QUALITY-003', 'Propagate the failure or handle the expected error explicitly.'],
  ['DB-002', 'Use the owning migration role and register the file in the bootstrap.'],
  ['DB-003', 'Query local tables in postgres.ts. Leave saves and effects to @app/documents.'],
  ['HARNESS-001', 'Restore strict NodeNext settings without workspace aliases.'],
  ['QUALITY-004', 'Validate numeric input without silent coercion to zero.'],
  ['TS-005', 'Validate and narrow instead of double casting.'],
  ['TS-004', 'Fix the underlying type or rule violation. Remove the suppression.'],
]);

function describe(log) {
  const ids =
    log.match(
      /\b(?:ARCH|DB|QUALITY|TS|HARNESS)-\d{3}\b|\bTS\d{4,5}\b|\b(?:eslint|typescript|unicorn|oxc|quality)\([a-z-]{1,65}\)/g,
    ) ?? [];
  const unique = [...new Set(ids)].slice(0, 8);
  const tips = unique.flatMap((id) => repairs.get(id) ?? []).slice(0, 3);
  return unique.length ? [unique.join(', ') + '.', ...tips].join(' ') : '';
}

function execute(command, args, timeout) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd: root,
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true,
      env: { ...process.env, NO_COLOR: '1' },
    });
    let log = '';
    let timedOut = false;
    const collect = (chunk) => {
      if (log.length < 32_768) {
        log += chunk.toString().slice(0, 32_768 - log.length);
      }
    };
    child.stdout.on('data', collect);
    child.stderr.on('data', collect);
    const timer = setTimeout(() => {
      timedOut = true;
      if (child.pid) {
        try {
          // POSIX process group includes the check's descendants.
          process.kill(-child.pid, 'SIGKILL');
        } catch {
          child.kill('SIGKILL');
        }
      }
    }, timeout);
    child.once('error', () => {
      clearTimeout(timer);
      resolve({ issue: 'Cannot launch check. Verify Node, pnpm and the frozen install.', failed: [] });
    });
    child.once('close', (code) => {
      clearTimeout(timer);
      if (timedOut) {
        return resolve({ issue: 'Check timed out.', failed: [] });
      }
      if (code === 0) {
        return resolve({ issue: '', failed: [] });
      }
      const issues = describe(log);
      // check:agent prints one "FAIL pnpm <script>" line per failed check. A cut log may hide some.
      const failed = log.length < 32_768 ? [...log.matchAll(/^FAIL pnpm (\S+)/gm)].map((m) => m[1]) : [];
      resolve({ issue: issues ? 'Failed checks: ' + issues : 'Verification failed.', failed });
    });
  });
}

// Accept only the recorded RED: both halves rerun to the same reports. While the tests are under
// review, check:cards may also fail, only because the recorded HTTP proofs have no scenario row yet:
// that row belongs to BUILD. The proofs are the anchors pnpm factory red bound to the approved PLAN.
async function recorded(red, failed, review, deadline) {
  const names = failed ?? [];
  if (
    (failed && !failed.length) ||
    !names.every((name) => name === 'test' || (name === 'check:cards' && review)) ||
    Boolean(red.unit.failed) !== names.includes('test')
  ) {
    return 0;
  }
  const left = () => Math.max(1, deadline - Date.now());
  const { httpAnchor, httpRed, unitRed } = await import('../delivery/gates.mjs');
  if (names.includes('check:cards')) {
    const { analyze } = await import('../flow/analyze.ts');
    const { unmappedTitles } = await import('../context/operation.mjs');
    const titles = unmappedTitles(analyze());
    if (!titles.length || !titles.every((title) => red.http.anchors?.includes(httpAnchor(title)))) {
      return 0;
    }
  }
  // Both reruns apply the RED rules again: only assertion failures, only in acceptance test files.
  if (red.unit.failed && unitRed(left()).digest !== red.unit.digest) {
    return 0;
  }
  if (red.http.failed && httpRed(left()).digest !== red.http.digest) {
    return 0;
  }
  return red.unit.failed + red.http.failed;
}

// High risk records its expected failures in red.json before production edits. Recognise exactly
// that run instead of asking for a fix, which the edit guard would allow only in the tests.
// `failed` is null when check:agent passed.
async function factory(failed, deadline) {
  const branch = git('branch', '--show-current').trim();
  if (!branch.startsWith('feature/')) {
    return null;
  }
  const id = branch.slice('feature/'.length);
  process.chdir(root);
  const { configOf, nextStep, readJSON, state } = await import('../delivery/workflow.mjs');
  const { config, behind } = configOf(id, true);
  const high = config.risk === 'high';
  if (behind) {
    // Every factory command, a new RED included, waits for the rebase.
    const note = 'Main moved into this branch after its recorded base.';
    return { id, high, next: 'pnpm factory rebase ' + id, matched: 0, note };
  }
  if (!high) {
    return null;
  }
  const feature = { id, high, next: 'pnpm factory status ' + id, matched: 0, note: '' };
  try {
    const status = state(id);
    feature.next = nextStep(status);
    // state() rebinds red.json to this feature, its base and the staged tests on every call.
    const review = status.stage === 'cases' && Boolean(status.request || status.findings);
    if (status.stage === 'cases' && !review) {
      // Missing or stale. Staged HTTP tests may fail although check:agent passes.
      feature.note =
        'The CASES stage of ' + id + ' has no current RED. Record only the tests that PLAN and CASES.md name: ' +
        'an unrelated failing test is another cause, not part of the RED.';
    } else if (review || status.passed.includes('cases')) {
      const red = readJSON('.features/' + id + '/red.json');
      // Passing checks never ran the HTTP tests. Verify an HTTP RED while its tests are under review.
      // A replayed RED was measured on a clean baseline, so this checkout cannot reproduce it.
      if (!failed && review && red.http.failed && !red.replay) {
        feature.note = 'pnpm test:http does not fail exactly as red.json of ' + id + ' records.';
      }
      if (failed || feature.note) {
        feature.matched = await recorded(red, failed, review, deadline);
      }
    }
  } catch {
    // An unreadable state or a rerun that RED would reject is reported, never exempted.
  }
  return feature;
}

function edits(input) {
  const tool = input.tool_input ?? {};
  if (agent === 'codex') {
    const paths = [
      ...String(tool.command ?? '').matchAll(/^\*\*\* (?:Add File|Update File|Move to): (.+)$/gm),
    ];
    return sources(
      paths.map((match) => match[1]),
      input.cwd ?? root,
    );
  }
  const path = tool.file_path ?? tool.path ?? input.file_path;
  if (cursor && !path) {
    // Older payloads do not always include the target of Write.
    const changed = git(
      'ls-files',
      '-z',
      '--modified',
      '--others',
      '--exclude-standard',
      '--',
      'apps',
      'packages',
    );
    return sources(changed.split('\0'));
  }
  return sources([path], input.cwd ?? root);
}

async function run(input) {
  if (editing) {
    const files = edits(input);
    if (!files.length) {
      return {};
    }
    const { issue } = await execute(linter, ['--deny-warnings', '--', ...files], 8000);
    return issue
      ? response(issue + ' Run pnpm check:lint. Fix the modified source without disabling any rules.')
      : {};
  }
  if (cursor ? input.status !== 'completed' || input.loop_count !== 0 : input.stop_hook_active !== false) {
    return {};
  }
  try {
    if (!git('status', '--porcelain=v1', '-z', '--untracked-files=normal', '--', '.')) {
      return {};
    }
  } catch {
    // When Git metadata is unavailable, err on the side of running checks.
  }
  const started = Date.now();
  const { issue, failed } = await execute('pnpm', ['check:agent'], 90_000);
  let feature = null;
  try {
    // Leave room within the 100 s client timeout for the RED rerun.
    feature = await factory(issue ? failed : null, started + 95_000);
  } catch {
    // Not a factory feature.
  }
  if (feature?.matched) {
    const message =
      '[FACTORY] Only the recorded RED of ' + feature.id + ' fails: the same ' + feature.matched +
      ' failing acceptance assertion(s) as red.json. The turn may end. Next factory step: ' + feature.next;
    // Cursor's stop hook has no message that does not also continue the agent.
    return cursor ? {} : { systemMessage: message };
  }
  if (!issue && !feature?.note) {
    return {};
  }
  const step = 'Next factory step: ' + feature?.next + '. ';
  const repair = feature?.high
    ? 'Never weaken or delete acceptance tests of ' + feature.id + ' to pass. Correcting one reopens CASES: ' +
      'stage it, run pnpm factory red ' + feature.id + ' and pnpm factory run ' + feature.id +
      ' for a new review. Fix other causes. ' + step
    : feature
      ? step + 'Preserve all gates, tests and permissions. '
      : 'Fix only issues caused by your task, then re-run it. Preserve all gates, tests and permissions. ';
  return response(
    (issue ? issue + ' Run pnpm check:agent to inspect the first failing check. ' : '[FACTORY] ') +
      (feature?.note ? feature.note + ' ' : '') + repair + 'Report remaining failures if blocked.',
  );
}

try {
  const input = JSON.parse(readFileSync(0, 'utf8'));
  process.stdout.write(JSON.stringify(await run(input)) + '\n');
} catch {
  // A malformed payload must never trigger an unbounded follow-up.
  process.stderr.write('Hook input or path error. Run pnpm check:agent manually.\n');
  process.stdout.write('{}\n');
}
