import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { git, root } from './files.mjs';
import { isCasePath } from '../delivery/gates.mjs';
import { configOf, state } from '../delivery/workflow.mjs';

const client = process.argv[2];
const message = '[FACTORY] Product changes require separate reviews and chat approvals of SPEC and PLAN.';
const reason = [
  message,
  'The main agent must automatically follow .agents/skills/factory/SKILL.md for ordinary Polish or English requests.',
  'For an active feature run pnpm factory status <id> first. Never ask the user to type a command.',
  'During design edit only Markdown in the active feature. High risk requires CASES review before product code. After PLAN, prepare only the acceptance tests.',
].join(' ');
const denial =
  client === 'cursor'
    ? { permission: 'deny', user_message: message, agent_message: reason }
    : {
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          permissionDecision: 'deny',
          permissionDecisionReason: reason,
        },
      };

function product(path) {
  return (
    /^(apps|packages)\/.+\.(?:[cm]?ts|tsx)$/i.test(path) ||
    /^db\/.+\.sql$/i.test(path) ||
    /^tools\/db\/(?:.*\/)?(?:test|[^/]+\.(?:test|spec))\.[cm]?[jt]sx?$/i.test(path)
  );
}

// Check both names, including new files created through a linked parent directory.
function targets(cwd, path) {
  const file = resolve(cwd, path);
  let existing = file;
  while (!lstatSync(existing, { throwIfNoEntry: false })) {
    existing = dirname(existing);
  }
  const actual = resolve(realpathSync(existing), relative(existing, file));
  return [file, actual].map((p) => relative(root, p).replaceAll('\\', '/'));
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
    return denial;
  }
  process.chdir(root);
  const { config } = configOf(id);
  const design = state(id, 'plan');
  if (!design.passed.includes('plan')) {
    return denial;
  }
  if (
    config.risk === 'standard' ||
    files.every((p) => isCasePath(p) || (p.startsWith('.features/' + id + '/') && p.endsWith('.md')))
  ) {
    return {};
  }
  return state(id, true).passed.includes('cases') ? {} : denial;
}
try {
  process.stdout.write(JSON.stringify(guard()) + '\n');
} catch {
  process.stdout.write(JSON.stringify(denial) + '\n');
}
