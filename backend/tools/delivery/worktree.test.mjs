import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';

const cli = join(import.meta.dirname, 'cli.mjs');

function linked(t, branch) {
  const parent = mkdtempSync(join(tmpdir(), 'chat worktree '));
  t.after(() => rmSync(parent, { force: true, recursive: true }));
  const main = join(parent, 'repo');
  const cwd = join(parent, 'T3 thread');
  const options = {
    cwd,
    env: { PATH: process.env.PATH, HOME: parent, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' },
    encoding: 'utf8',
    stdio: 'pipe',
  };
  const gitAt = (path, ...args) => execFileSync('git', args, { ...options, cwd: path }).trim();
  const git = (...args) => gitAt(cwd, ...args);
  const primary = (...args) => gitAt(main, ...args);
  const factory = (...args) => JSON.parse(execFileSync(process.execPath, [cli, ...args], options));
  gitAt(parent, 'init', '-q', '-b', 'main', main);
  primary('config', 'user.name', 'Starter test');
  primary('config', 'user.email', 'test@example.invalid');
  primary('commit', '--allow-empty', '-qm', 'main');
  primary('worktree', 'add', '-q', ...(branch ? ['-b', branch] : ['--detach']), cwd, 'main');
  return { cwd, factory, git, primary };
}

for (const branch of ['t3/start', 'feature/discount-cap', null]) {
  void test('starts in a clean linked checkout at main from ' + (branch ?? 'detached HEAD'), (t) => {
    const { cwd, factory, git, primary } = linked(t, branch);
    const start = factory('new', 'discount-cap', 'high');
    assert.equal(start.stage, 'idea');
    assert.equal(start.base, primary('rev-parse', 'main'));
    assert.equal(git('branch', '--show-current'), 'feature/discount-cap');
    assert.equal(primary('branch', '--show-current'), 'main');
    assert.equal(primary('status', '--porcelain'), '');
    writeFileSync(join(cwd, '.features/discount-cap/IDEA.md'), 'Cap order discounts at 40 percent.');
    const task = factory('run', 'discount-cap');
    assert.equal(task.action, 'spawn');
    const packet = JSON.parse(readFileSync(resolve(cwd, task.packet), 'utf8'));
    assert.equal(packet.header.risk, 'high');
    assert.match(packet.payload.documents['IDEA.md'], /40 percent/);
    assert.notEqual(git('rev-parse', '--absolute-git-dir'), primary('rev-parse', '--absolute-git-dir'));
    assert.equal(
      existsSync(join(primary('rev-parse', '--absolute-git-dir'), 'factory-session/discount-cap.json')),
      false,
    );
  });
}

void test('preserves dirty work, existing names and commits outside the main baseline', (t) => {
  const { cwd, factory, git } = linked(t, 't3/start');
  const file = join(cwd, 'unrelated.txt');
  writeFileSync(file, 'save me');
  assert.throws(() => factory('new', 'discount-cap'), /clean checkout/);
  assert.equal(readFileSync(file, 'utf8'), 'save me');
  git('add', 'unrelated.txt');
  assert.throws(() => factory('new', 'discount-cap'), /clean checkout/);
  git('commit', '-qm', 'Unrelated work');
  assert.throws(() => factory('new', 'discount-cap'), /divergent/);
  assert.equal(git('branch', '--show-current'), 't3/start');
  git('switch', '-qc', 't3/next', 'main');
  git('branch', 'feature/exists');
  assert.throws(() => factory('new', 'exists'), /local feature/);
  git('update-ref', 'refs/remotes/origin/feature/discount-cap', 'HEAD');
  assert.throws(() => factory('new', 'discount-cap'), /remote feature/);
  assert.equal(git('branch', '--show-current'), 't3/next');
  assert.equal(existsSync(join(cwd, '.features')), false);
});
