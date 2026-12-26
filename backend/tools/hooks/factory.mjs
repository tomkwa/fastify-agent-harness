import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { git, root } from './files.mjs';
import { isCasePath } from '../delivery/gates.mjs';
import { configOf, nextStep, state } from '../delivery/workflow.mjs';

const client = process.argv[2];
// The first sentence names what is missing now. Cursor shows only that one to the user.
function deny(message, ...guidance) {
  const reason = [message, ...guidance].join(' ');
  return client === 'cursor'
    ? { permission: 'deny', user_message: message, agent_message: reason }
    : {
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          permissionDecision: 'deny',
          permissionDecisionReason: reason,
        },
      };
}
// Outside a readable feature the guard cannot tell the stage, so it states the whole rule.
const denial = deny(
  '[FACTORY] Product changes require a SPEC the user approved in chat and a reviewed PLAN.',
  'The main agent must automatically follow .agents/skills/factory/SKILL.md for ordinary Polish or English requests.',
  'For an active feature run pnpm factory status <id> first. Never ask the user to type a command.',
  'During design edit only Markdown in the active feature. High risk requires CASES review before product code. After PLAN, prepare only the acceptance tests.',
);

function product(path) {
  return (
    /^(apps|packages)\/.+\.(?:[cm]?ts|tsx)$/i.test(path) ||
    /^db\/.+\.sql$/i.test(path) ||
    /^tools\/db\/(?:.*\/)?(?:test|[^/]+\.(?:test|spec))\.[cm]?[jt]sx?$/i.test(path)
  );
}

// Check both names, including new files created through a linked parent directory. A name that is outside only because
// the root itself was reached through a link, such as /var on macOS, says nothing.
function targets(cwd, path) {
  const file = resolve(cwd, path);
  let existing = file;
  while (!lstatSync(existing, { throwIfNoEntry: false })) {
    existing = dirname(existing);
  }
  const actual = resolve(realpathSync(existing), relative(existing, file));
  const [named, real] = [file, actual].map((p) => relative(root, p).replaceAll('\\', '/'));
  return named.startsWith('../') && !real.startsWith('../') ? [real] : [named, real];
}

function guard() {
  if (!['codex', 'claude', 'cursor'].includes(client)) {
    return denial;
  }
  const event = JSON.parse(readFileSync(0, 'utf8'));
  const input = event.tool_input ?? {};
  const header = /^\*\*\* (?:Add File|Update File|Delete File|Move to):(.*)$/gm;
  const paths =
    client === 'codex'
      ? [...input.command.matchAll(header)].map((m) => m[1].trim())
      : [input.file_path, input.path, event.file_path].filter((p) => p !== undefined && p !== null);
  if (!paths.length || !paths.every((p) => typeof p === 'string' && p.trim())) {
    return denial;
  }
  const files = paths.flatMap((p) => targets(event.cwd || root, p));
  const branch = git('branch', '--show-current').trim();
  if (!branch.startsWith('feature/')) {
    return files.some(product) ? denial : {};
  }
  const id = branch.slice('feature/'.length);
  const docs = files.every((p) => p.startsWith('.features/' + id + '/') && p.endsWith('.md'));
  if (docs) {
    return {};
  }
  if (files.some((p) => p.startsWith('.features/') && !p.endsWith('.md'))) {
    return deny(
      '[FACTORY] Only the factory CLI writes feature state.',
      'Never edit ledger.json, red.json or other non-Markdown files in .features/. Run pnpm factory status ' + id + '.',
    );
  }
  process.chdir(root);
  const { config, behind } = configOf(id, true);
  if (behind) {
    return deny(
      '[FACTORY] Main moved into this branch after its recorded base.',
      'Run pnpm factory rebase ' + id + ', then pnpm factory status ' + id + '. Never ask the user to type a command.',
    );
  }
  const design = state(id, 'plan');
  if (!design.passed.includes('plan')) {
    const missing = ['SPEC', 'PLAN'].filter((s) => !design.passed.includes(s.toLowerCase()));
    return deny(
      '[FACTORY] Product changes wait for the approval of ' + missing.join(' and ') + '.',
      'Next factory step: ' + nextStep(design) + '.',
      'Until then edit only Markdown in .features/' + id + '/. Follow .agents/skills/factory/SKILL.md and never ask the user to type a command.',
    );
  }
  if (
    config.risk === 'standard' ||
    files.every((p) => isCasePath(p) || (p.startsWith('.features/' + id + '/') && p.endsWith('.md')))
  ) {
    return {};
  }
  const cases = state(id, true);
  return cases.passed.includes('cases')
    ? {}
    : deny(
        '[FACTORY] High risk: product code waits for an independent CASES APPROVE. SPEC and PLAN are already approved.',
        'Next factory step: ' + nextStep(cases) + '.',
        'Until then edit only the acceptance tests (packages/<module>/tests/*.test.ts, tools/db/http.test.mjs) and Markdown in .features/' +
          id + '/. Never ask the user to approve CASES or to type a command.',
      );
}
try {
  process.stdout.write(JSON.stringify(guard()) + '\n');
} catch {
  process.stdout.write(JSON.stringify(denial) + '\n');
}
