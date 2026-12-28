import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { root } from './files.mjs';
import { isProseDoc } from '../delivery/gates.mjs';

const read = (file) => readFileSync(join(root, file), 'utf8');

function run(prompt) {
  const result = spawnSync(process.execPath, ['tools/hooks/brief.mjs'], {
    cwd: root,
    encoding: 'utf8',
    env: { PATH: '' },
    input: JSON.stringify({ prompt }),
    timeout: 5000,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  assert.doesNotMatch(result.stdout + result.stderr, /PRIVATE_BODY/);
  return JSON.parse(result.stdout);
}

void test('factory context uses only a validated ID without invoking a client, Git or a reviewer', () => {
  for (const prefix of ['/factory ', '$factory ']) {
    const id = 'a'.repeat(48);
    const { hookSpecificOutput } = run(prefix + id);
    assert.equal(hookSpecificOutput.hookEventName, 'UserPromptSubmit');
    assert.ok(hookSpecificOutput.additionalContext.includes('pnpm factory status ' + id));
    const a = run(prefix + 'order-discounts PRIVATE_BODY');
    const b = run(prefix + 'order-discounts\n$(PRIVATE_BODY)');
    assert.deepEqual(a, b);
    assert.match(a.hookSpecificOutput.additionalContext, /factory\/SKILL.md/);
    assert.match(a.hookSpecificOutput.additionalContext, /user has approved SPEC and a reviewer PLAN/);
  }
});

void test('factory header rejects malformed slugs, shell syntax and embedded mentions', () => {
  for (const input of [
    'Read /factory discounts',
    '/factory',
    '/factory ../orders',
    '/factory orders/extra',
    '/factory orders;PRIVATE_BODY',
    '$factory orders$(PRIVATE_BODY)',
    '/factory order--discounts',
    '/factory order-',
    '/factory ORDERS',
    '/factory ' + 'a'.repeat(49),
  ]) {
    assert.deepEqual(run(input), {});
  }
});

void test('the coordinator exists for Codex, Claude Code and Cursor', () => {
  assert.equal(read('.agents/skills/factory/SKILL.md'), read('.claude/skills/factory/SKILL.md'));
  // Codex and Cursor read AGENTS.md and .agents/skills themselves, Claude Code through the import and its copies.
  assert.match(read('AGENTS.md'), /\.agents\/skills\/factory\/SKILL\.md/);
  assert.match(read('CLAUDE.md'), /^@AGENTS\.md$/m);
});

void test('both clients load the same one-round reviewer contract and inherit the session model', () => {
  const role = read('.codex/agents/sol-reviewer.toml');
  const claude = read('.claude/agents/sol-reviewer.md');
  const coordinator = read('.agents/skills/factory/SKILL.md');
  assert.match(role, /^name = "sol-reviewer"$/m);
  assert.doesNotMatch(role, /^model(?:_provider)?\s*=/m);
  assert.match(claude, /^name: sol-reviewer$/m);
  assert.match(claude, /^tools: Read, Grep, Glob$/m);
  assert.match(claude, /^model: inherit$/m);
  const contract = role.split('"""')[1].trim();
  assert.equal(claude.split('\n---\n')[1].trim(), contract);
  assert.match(contract, /Never delegate/);
  // The arbiter reads the same words in both clients. Claude Code pins the model the arbiter was tested with.
  const arbiter = read('.claude/agents/sol-arbiter.md');
  assert.match(arbiter, /^tools: Read, Grep, Glob\nmodel: claude-opus-5-6\neffort: high$/m);
  assert.equal(arbiter.split('\n---\n')[1].trim(), read('.codex/agents/sol-arbiter.toml').split('"""')[1].trim());
  assert.match(coordinator, /sol-arbiter/);
  const simplifier = read('.claude/agents/sol-simplifier.md');
  assert.match(simplifier, /^tools: Read, Grep, Glob\nmodel: claude-opus-5-6\neffort: high$/m);
  assert.equal(simplifier.split('\n---\n')[1].trim(), read('.codex/agents/sol-simplifier.toml').split('"""')[1].trim());
  assert.match(coordinator, /Simplify once per feature.*sol-simplifier/);
  assert.match(coordinator, /spawn_agent/);
  assert.match(coordinator, /subagent_type: sol-reviewer/);
  assert.match(coordinator, /wait-for-user/);
  assert.match(coordinator, /end the turn/);
});

void test('unmarked chat gives static guidance without inferring an ID or granting approval', () => {
  const hint = run('Zrób mi taki feature, żeby rabat był do 40% PRIVATE_BODY');
  const text = hint.hookSpecificOutput.additionalContext;
  assert.match(text, /automatically read and follow .agents\/skills\/factory/);
  assert.match(text, /Keep questions read-only/);
  assert.match(text, /grants no consent/);
  assert.doesNotMatch(text, /pnpm factory (?:new|approve)|40%/);
  for (const prompt of [
    'Jak działają rabaty?',
    'Akceptuję plan',
    'Dodaj faktury $(PRIVATE_BODY)',
    'Could you add an invoice lookup?',
    'Nie akceptuję tego planu',
  ]) {
    assert.deepEqual(run(prompt), hint);
  }
  assert.deepEqual(run('  '), {});
});

void test('project instructions route plain requests and keep the parent in the current T3 workspace', () => {
  const skill = read('.agents/skills/factory/SKILL.md');
  assert.match(skill.split('\n')[2], /Zrób mi taki feature/);
  assert.match(skill, /delegate_task/);
  // The look for equal things comes before the feature exists, so its question comes before any document.
  assert.match(skill, /\n- \*\*One of several\?\*\* Before the first document.*ask in your first message.*\n- \*\*New feature\.\*\*/);
  // The signpost sends a plain or hurried request and every reply to open work to the same file.
  const signpost = read('AGENTS.md');
  assert.match(signpost, /\n\| Wants something built[^|]*skip the steps[^|]*\| \[factory\]\(\.agents\/skills\/factory\/SKILL\.md\)/);
  assert.match(signpost, /\n\| Goes on with such work[^|]*Akceptuję[^|]*Kontynuuj[^|]*\| factory, \*\*Start or resume\*\*/);
  assert.match(skill, /Stay in the project root and in this thread's workspace/);
  assert.match(skill, /git ls-tree --name-only main \.features\//);
  const project = JSON.parse(read('t3.json'));
  assert.equal(project.defaultThreadEnvMode, 'worktree');
  const setup = project.scripts.filter((action) => action.runOnWorktreeCreate);
  assert.equal(setup.length, 1);
  assert.equal(setup[0].command, 'pnpm install --frozen-lockfile');
  assert.equal(setup[0].async, false);
});

void test('instructions state once, where agents start, that a scenario card needs a feature, and point there', () => {
  const rule = /scenario card in `docs\/features\/` is not documentation-only/i;
  assert.match(read('AGENTS.md'), rule);
  for (const path of ['.agents/skills/trace-request/SKILL.md', '.agents/skills/implement-feature/SKILL.md']) {
    assert.match(read(path), /scenario card[^\n]*\(AGENTS\.md\)/, path);
  }
  // The CI rule itself is unchanged.
  assert.equal(isProseDoc('docs/features/orders.place.md'), false);
  assert.equal(isProseDoc('docs/agents/operations.md'), false);
  assert.equal(isProseDoc('docs/hooki.md'), true);
});
