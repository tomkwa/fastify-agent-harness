import { test, after, before } from 'node:test';
import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { root } from './files.mjs';

// A disposable Git repository, including spaces, with real Oxlint, pnpm and Lefthook.
const dir = mkdtempSync(join(tmpdir(), 'hook test '));
const env = {
  ...process.env,
  CLAUDE_PROJECT_DIR: dir,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
};
for (const name of ['GIT_INDEX_FILE', 'GIT_DIR', 'GIT_WORK_TREE', 'GIT_OBJECT_DIRECTORY', 'GIT_PREFIX']) {
  delete env[name];
}
const filename = 'packages/orders/src/a $(touch INJECTED).ts';
const full = join(dir, filename);
const lintError = 'debugger;\n';
const ok = 'export const id = 42;\n';
const lefthook = join(dir, 'node_modules/.bin/lefthook');

function cmd(command, args, stdin = '', success = true) {
  const result = spawnSync(command, args, {
    cwd: dir,
    env,
    input: stdin,
    encoding: 'utf8',
    timeout: 20_000,
  });
  assert.ifError(result.error);
  assert.notEqual(result.status, null);
  assert.equal(result.status === 0, success, result.stdout + result.stderr);
  return result.stdout + (success ? '' : result.stderr);
}

const from = (cwd, command, args, input) => spawnSync(command, args, { cwd, env, input, encoding: 'utf8', timeout: 20_000 });

function event(agent, phase) {
  const cursor = agent === 'cursor';
  const file = agent === 'claude' ? '.claude/settings.json' : '.' + agent + '/hooks.json';
  const hooks = JSON.parse(readFileSync(join(root, file), 'utf8')).hooks;
  const name = phase === 'edit' ? 'PostToolUse' : 'Stop';
  const config = hooks[cursor ? name[0].toLowerCase() + name.slice(1) : name][0];
  return { matcher: config.matcher, command: cursor ? config.command : config.hooks[0].command };
}

function invoke(agent, phase, data) {
  const hook = event(agent, phase);
  if (phase === 'edit') {
    assert.match(data.tool_name, new RegExp(hook.matcher));
  }
  return JSON.parse(cmd('sh', ['-c', hook.command], JSON.stringify({ cwd: dir, ...data })));
}

before(() => {
  mkdirSync(join(dir, 'tools/hooks'), { recursive: true });
  mkdirSync(join(dir, 'packages/orders/src'), { recursive: true });
  for (const name of [
    'tools/hooks/run.mjs',
    'tools/hooks/files.mjs',
    'tools/hooks/staged.mjs',
    'tools/hooks/pre-push.mjs',
    'lefthook.yml',
  ]) {
    copyFileSync(join(root, name), join(dir, name));
  }
  mkdirSync(join(dir, 'node_modules/.bin'), { recursive: true });
  for (const name of ['oxlint', 'lefthook']) {
    symlinkSync(join(root, 'node_modules/.bin', name), join(dir, 'node_modules/.bin', name));
  }
  writeFileSync(join(dir, 'pnpm-workspace.yaml'), 'verifyDepsBeforeRun: false\n');
  writeFileSync(join(dir, '.gitignore'), 'node_modules\n');
  writeFileSync(join(dir, '.oxlintrc.json'), '{"rules":{"no-debugger":"error"}}');
  writeFileSync(
    join(dir, 'verify.mjs'),
    [
      "import {existsSync} from 'node:fs';",
      "if (existsSync('fail') || existsSync('.git/fail')) {console.error('ARCH-001 DO_NOT_PASTE'); process.exitCode = 1;}",
    ].join('\n'),
  );
  writeFileSync(
    join(dir, 'package.json'),
    JSON.stringify({
      private: true,
      scripts: { 'check:agent': 'node verify.mjs', check: 'node verify.mjs' },
    }),
  );
  writeFileSync(full, ok);
  cmd('git', ['init', '-q']);
  cmd('git', ['config', 'user.name', 'Fixture']);
  cmd('git', ['config', 'user.email', 'fixture@example.invalid']);
  cmd('git', ['add', '.']);
  cmd('git', ['commit', '-qm', 'fixture']);
});
after(() => rmSync(dir, { recursive: true, force: true }));

for (const agent of ['codex', 'claude', 'cursor']) {
  const payload = {
    tool_name: agent === 'codex' ? 'apply_patch' : agent === 'claude' ? 'Edit' : 'Write',
    tool_input:
      agent === 'codex'
        ? { command: '*** Begin Patch\n*** Update File: ' + filename + '\n*** End Patch' }
        : { file_path: full },
  };
  const stop = agent === 'cursor' ? { loop_count: 0, status: 'completed' } : { stop_hook_active: false };
  void test(agent + ' post-edit passes a clean file and reports a real lint error', () => {
    writeFileSync(full, ok);
    assert.deepEqual(invoke(agent, 'edit', payload), {});
    writeFileSync(full, lintError);
    const result = invoke(agent, 'edit', payload);
    const hint = agent === 'cursor' ? result.additional_context : result.hookSpecificOutput.additionalContext;
    assert.match(hint, /no-debugger/);
    assert.equal(existsSync(join(dir, 'INJECTED')), false);
    writeFileSync(full, ok);
  });
  void test(agent + ' stop on dirty repository accepts success and requests exactly one repair', () => {
    const bad = join(dir, 'fail');
    writeFileSync(full, 'export const id = 43;\n');
    assert.deepEqual(invoke(agent, 'stop', stop), {});
    writeFileSync(bad, '');
    const result = invoke(agent, 'stop', stop);
    if (agent !== 'cursor') {
      assert.equal(result.decision, 'block');
    }
    const message = agent === 'cursor' ? result.followup_message : result.reason;
    assert.match(message, /ARCH-001/);
    assert.match(message, /public @app/);
    assert.match(message, /pnpm check:agent/);
    assert.doesNotMatch(message, /DO_NOT_PASTE/);
    assert.deepEqual(invoke(agent, 'stop', { ...stop, loop_count: 1, stop_hook_active: true }), {});
    if (agent === 'cursor') {
      assert.deepEqual(invoke(agent, 'stop', { ...stop, status: 'aborted' }), {});
    }
    rmSync(bad);
    writeFileSync(full, ok);
  });
}

void test('Ignore linked targets outside source directories, deleted files and unknown stop states', () => {
  const link = join(dir, 'packages/orders/src/link.ts');
  writeFileSync(join(dir, 'outside.ts'), lintError);
  symlinkSync(join(dir, 'outside.ts'), link);
  for (const path of [link, join(dir, 'packages/orders/src/removed.ts')]) {
    assert.deepEqual(invoke('claude', 'edit', { tool_name: 'Write', tool_input: { file_path: path } }), {});
  }
  assert.deepEqual(invoke('codex', 'stop', {}), {});
  rmSync(link);
  rmSync(join(dir, 'outside.ts'));
});

void test('A clean working tree does not trigger a retry, even when a check would fail', () => {
  writeFileSync(join(dir, '.git/fail'), '');
  assert.equal(cmd('git', ['status', '--porcelain']), '');
  assert.deepEqual(invoke('codex', 'stop', { stop_hook_active: false }), {});
  rmSync(join(dir, '.git/fail'));
});

void test('agent hooks work in a template below the root of the repository, factory and Git hooks refuse in one sentence', () => {
  const nested = join(dir, 'services/back end');
  mkdirSync(join(nested, 'tools/hooks'), { recursive: true });
  mkdirSync(join(nested, 'packages/orders/src'), { recursive: true });
  for (const name of ['run.mjs', 'files.mjs']) {
    copyFileSync(join(root, 'tools/hooks', name), join(nested, 'tools/hooks', name));
  }
  mkdirSync(join(nested, 'node_modules/.bin'), { recursive: true });
  symlinkSync(join(root, 'node_modules/.bin/oxlint'), join(nested, 'node_modules/.bin/oxlint'));
  const file = join(nested, 'packages/orders/src/a.ts');
  writeFileSync(file, lintError);
  const edited = JSON.stringify({ cwd: nested, tool_input: { command: '*** Begin Patch\n*** Update File: ' + file + '\n*** End Patch' } });
  const { stdout } = from(join(nested, 'packages/orders'), 'sh', ['-c', event('codex', 'edit').command], edited);
  assert.match(stdout, /no-debugger/);

  const cli = [join(root, 'tools/delivery/cli.mjs'), 'root'];
  const refused = from(nested, process.execPath, cli);
  assert.equal(refused.status, 1);
  assert.equal(refused.stderr, '[FACTORY] Factory and the Git hooks work only when the template is the root of its own Git repository, see README.md.\n');
  assert.equal(from(dir, process.execPath, cli).status, 0);
  assert.match(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).scripts['hooks:install'], /^node tools\/delivery\/cli\.mjs root && /);
  rmSync(join(dir, 'services'), { recursive: true });
});

void test('Git pre-commit rejects lint and pre-push propagates the project result', () => {
  cmd(lefthook, ['install']);
  writeFileSync(full, lintError);
  cmd('git', ['add', '--', filename]);
  assert.match(cmd('git', ['commit', '-qm', 'blocked'], '', false), /no-debugger/);
  writeFileSync(full, 'export const id = 44;\n');
  cmd('git', ['add', '--', filename]);
  cmd('git', ['commit', '-qm', 'valid']);
  // Documentation outside feature/<id> commits without a feature, matching the CI exemption.
  cmd('git', ['switch', '-qc', 'docs/typo']);
  writeFileSync(join(dir, 'README.md'), 'Typo fixed\n');
  cmd('git', ['add', 'README.md']);
  cmd('git', ['commit', '-qm', 'docs: fix typo']);
  cmd(lefthook, ['run', 'pre-push']);
  writeFileSync(join(dir, 'fail'), '');
  assert.match(cmd(lefthook, ['run', 'pre-push'], '', false), /ARCH-001/);
  assert.equal(existsSync(join(dir, 'INJECTED')), false);
});

void test('pre-push checks the pushed commit, not the files on disk', () => {
  rmSync(join(dir, 'fail'), { force: true });
  const remote = join(dir, 'node_modules/remote.git');
  cmd('git', ['init', '-q', '--bare', remote]);
  writeFileSync(join(dir, 'fail'), '');
  cmd('git', ['add', 'fail']);
  cmd('git', ['commit', '-qm', 'broken', '--no-verify']);
  rmSync(join(dir, 'fail'));
  assert.match(cmd('git', ['push', remote, 'HEAD:refs/heads/x'], '', false), /ARCH-001/);
  // Unfinished work may only go to a branch that says so.
  cmd('git', ['push', remote, 'HEAD:refs/heads/blocked/x']);
  // The reverse: a good commit is not blocked by unfinished work on disk.
  cmd('git', ['reset', '-q', '--hard', 'HEAD~1']);
  writeFileSync(join(dir, 'fail'), '');
  cmd('git', ['push', remote, 'HEAD:refs/heads/x']);
  cmd('git', ['push', remote, ':refs/heads/x']);
});
