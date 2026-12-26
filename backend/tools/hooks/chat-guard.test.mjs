import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { root } from './files.mjs';
import { isProseDoc } from '../delivery/gates.mjs';

function fixture(t) {
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), 'chat guard ')));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const env = {
    PATH: process.env.PATH,
    HOME: cwd,
    CLAUDE_PROJECT_DIR: cwd,
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
  };
  const git = (...args) => execFileSync('git', args, { cwd, env });
  git('init', '-q', '-b', 'main');
  for (const file of [
    'tools/hooks/files.mjs',
    'tools/hooks/factory.mjs',
    'tools/delivery/protocol.mjs',
    'tools/delivery/workflow.mjs',
    'tools/delivery/repository.mjs',
    'tools/delivery/gates.mjs',
    'tools/delivery/evidence.mjs',
  ]) {
    cpSync(join(root, file), join(cwd, file));
  }
  git('add', 'tools');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'Baseline');

  function edit(client, event) {
    const config = client === 'claude' ? '.claude/settings.json' : '.' + client + '/hooks.json';
    const { hooks } = JSON.parse(readFileSync(join(root, config), 'utf8'));
    const hook = client === 'cursor' ? hooks.preToolUse[0] : hooks.PreToolUse[0];
    assert.match(event.tool_name, new RegExp(hook.matcher));
    const command = client === 'cursor' ? hook.command : hook.hooks[0].command;
    const output = execFileSync('sh', ['-c', command], {
      cwd,
      env,
      encoding: 'utf8',
      timeout: 5000,
      input: JSON.stringify({ cwd, ...event }),
    });
    return JSON.parse(output);
  }
  return { cwd, git, edit };
}

const patch = (headers) => ({
  tool_name: 'apply_patch',
  tool_input: { command: '*** Begin Patch\n' + headers + '\n*** End Patch' },
});
const write = (file_path) => ({ tool_name: 'Write', tool_input: { file_path } });

function denied(result) {
  if ('permission' in result) {
    assert.equal(result.permission, 'deny');
    assert.doesNotMatch(result.user_message, /pnpm|\/factory/);
    return result.agent_message;
  }
  assert.equal(result.hookSpecificOutput?.permissionDecision, 'deny');
  assert.equal(result.hookSpecificOutput.hookEventName, 'PreToolUse');
  return result.hookSpecificOutput.permissionDecisionReason;
}

void test('a root reached through a link has the same rules, and a link from outside does not avoid them', (t) => {
  const { edit, cwd, git } = fixture(t);
  const alias = cwd + ' alias';
  symlinkSync(cwd, alias);
  t.after(() => rmSync(alias, { force: true }));
  git('switch', '-qc', 'feature/links');
  for (const from of [cwd, alias]) {
    assert.deepEqual(edit('claude', { cwd: from, ...write(join(from, '.features/links/PLAN.md')) }), {});
    assert.deepEqual(edit('claude', { cwd: from, ...write('.features/links/PLAN.md') }), {});
    denied(edit('claude', { cwd: from, ...write(join(from, 'packages/orders/src/price.ts')) }));
    denied(edit('claude', { cwd: from, ...write(join(from, '../secret.ts')) }));
  }
});

void test('on main each configured client blocks product edits and directs the parent to factory', (t) => {
  const { edit, cwd } = fixture(t);
  for (const [client, event] of [
    ['codex', patch('*** Add File: apps/api/src/new route.ts')],
    ['codex', patch('*** Delete File: packages/orders/tests/order.test.mts')],
    ['claude', write(join(cwd, 'db/migrations/orders/003-new.sql'))],
    ['claude', { tool_name: 'MultiEdit', tool_input: { file_path: 'tools/db/http-negative.test.mjs' } }],
    ['cursor', { tool_name: 'Edit', tool_input: { path: 'tools/db/test.mjs' } }],
    ['cursor', { tool_name: 'Write', file_path: 'apps/api/tests/route.test.cts' }],
    ['cursor', { ...write('docs/routes.md'), file_path: 'apps/api/src/app.ts' }],
  ]) {
    const hint = denied(edit(client, event));
    assert.match(hint, /\.agents\/skills\/factory\/SKILL\.md/);
    assert.match(hint, /SPEC.*PLAN/);
  }
});

void test('mixed patches and moves check both endpoints on another branch and detached HEAD', (t) => {
  const { edit, git, cwd } = fixture(t);
  git('switch', '-qc', 'fix/discounts');
  denied(edit('codex', patch('*** Update File: docs/text.md\n*** Move to: packages/orders/src/new.ts')));
  denied(edit('codex', patch('*** Update File: apps/api/src/app.ts\n*** Move to: docs/old.md')));
  git('switch', '-q', '--detach');
  denied(edit('codex', patch('*** Update File: README.md\n*** Update File: db/00-roles.sql')));
  denied(edit('claude', { ...write('../apps/api/src/app.ts'), cwd: join(cwd, 'tools') }));
  mkdirSync(join(cwd, 'packages/orders/src'), { recursive: true });
  symlinkSync('packages/orders/src', join(cwd, 'alias'));
  denied(edit('cursor', write('alias/added.ts')));
});

void test('ordinary maintenance stays open and indeterminate writes fail closed', (t) => {
  const { edit, git } = fixture(t);
  assert.deepEqual(edit('codex', patch('*** Update File: AGENTS.md\n*** Update File: docs/api.md')), {});
  assert.deepEqual(edit('claude', write('tools/hooks/factory.mjs')), {});
  assert.deepEqual(edit('cursor', write('tools/db/demo.mjs')), {});
  assert.deepEqual(edit('cursor', write('packages/orders/README.md')), {});
  denied(edit('codex', patch('unexpected format')));
  denied(edit('cursor', { tool_name: 'Write' }));
  denied(edit('claude', write('')));
  git('switch', '-qc', 'feature/discounts');
  assert.deepEqual(edit('claude', write('.features/discounts/IDEA.md')), {});
  denied(edit('claude', write('docs/api.md')));
  denied(edit('claude', write('.features/discounts/ledger.json')));
  assert.match(denied(edit('claude', write('apps/api/src/app.ts'))), /pnpm factory status/);
});

void test('documentation that CI accepts without a feature is never product to the edit guard', (t) => {
  const { edit, git } = fixture(t);
  git('switch', '-qc', 'docs/typo');
  const prose = ['README.md', ...readdirSync(join(root, 'docs')).map((name) => 'docs/' + name)].filter(isProseDoc);
  assert.ok(prose.includes('README.md') && prose.includes('docs/factory-loop.md'));
  assert.deepEqual(edit('codex', patch(prose.map((p) => '*** Update File: ' + p).join('\n'))), {});
  assert.deepEqual(edit('claude', write('docs/new-page.md')), {});
  for (const path of ['apps/api/src/app.ts', 'packages/orders/tests/a.test.ts', 'db/00-roles.sql', 'tools/db/http.test.mjs']) {
    assert.equal(isProseDoc(path), false, path);
    denied(edit('cursor', write(path)));
  }
});
