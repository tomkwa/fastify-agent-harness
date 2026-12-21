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
  ['ARCH-010', 'Create the pool in create<Name>. Import only Kysely types in postgres.ts.'],
  ['ARCH-011', 'Replace dynamic module loading with a static ESM import.'],
  ['ARCH-012', 'Inject configuration or I/O from the composition root.'],
  ['ARCH-013', 'Use the projected owner operation with plain request data. Leave construction to app.ts.'],
  ['QUALITY-003', 'Propagate the failure or handle the expected error explicitly.'],
  ['DB-002', 'Use the owning migration role and register the file in the bootstrap.'],
  ['DB-003', 'Bind the owner schema in create<Name> and query local tables in postgres.ts.'],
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
      resolve('Cannot launch check. Verify Node, pnpm and the frozen install.');
    });
    child.once('close', (code) => {
      clearTimeout(timer);
      if (timedOut) {
        return resolve('Check timed out.');
      }
      if (code === 0) {
        return resolve('');
      }
      const issues = describe(log);
      resolve(issues ? 'Failed checks: ' + issues : 'Verification failed.');
    });
  });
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
    const issue = await execute(linter, ['--deny-warnings', '--', ...files], 8000);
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
  const issue = await execute('pnpm', ['check:agent'], 90_000);
  return issue
    ? response(
        issue +
          ' Run pnpm check:agent to inspect the first failing check. ' +
          'Fix only issues caused by your task, then re-run it. Preserve all gates, tests and permissions. ' +
          'Report remaining failures if blocked.',
      )
    : {};
}

try {
  const input = JSON.parse(readFileSync(0, 'utf8'));
  process.stdout.write(JSON.stringify(await run(input)) + '\n');
} catch {
  // A malformed payload must never trigger an unbounded follow-up.
  process.stderr.write('Hook input or path error. Run pnpm check:agent manually.\n');
  process.stdout.write('{}\n');
}
