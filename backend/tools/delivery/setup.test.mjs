import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { devNull, tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const script = 'tools/delivery/setup.mjs';
const manifest = '.starter.json';

function starter(t) {
  const parent = mkdtempSync(join(tmpdir(), 'factory setup '));
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const cwd = join(parent, 'starter');
  const options = {
    cwd,
    env: { PATH: process.env.PATH, HOME: parent, GIT_CONFIG_GLOBAL: devNull, GIT_CONFIG_NOSYSTEM: '1' },
    encoding: 'utf8',
    stdio: 'pipe',
    timeout: 10_000,
  };
  const git = (...args) => execFileSync('git', args, options).trim();
  const setup = (...args) => execFileSync(process.execPath, [script, ...args], options);
  const write = (name, value) => writeFileSync(join(cwd, name), value);
  const read = (name) => readFileSync(join(cwd, name), 'utf8');
  const hasGit = () => existsSync(join(cwd, '.git'));
  mkdirSync(join(cwd, 'tools/delivery'), { recursive: true });
  copyFileSync(join(import.meta.dirname, 'setup.mjs'), join(cwd, script));
  write('package.json', '{}\n');
  write('read me.md', 'starter\n');
  git('init', '-q', '-b', 'main');
  git('add', '--', script, 'package.json', 'read me.md');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'Package');
  write('.env', 'ignored by packaging\n');
  setup('--manifest');
  rmSync(join(cwd, '.git'), { recursive: true });
  return { parent, git, setup, write, read, hasGit };
}

void test('a fresh ZIP gets one local main commit containing precisely the distribution', (t) => {
  const { setup, git, write, read } = starter(t);
  write('notes.txt', 'local');
  setup();
  assert.equal(git('branch', '--show-current'), 'main');
  assert.deepEqual(git('ls-tree', '-r', '--name-only', 'HEAD').split('\n'), [
    manifest,
    'package.json',
    'read me.md',
    script,
  ]);
  assert.equal(read('notes.txt'), 'local');
  assert.doesNotMatch(git('config', '--local', '--list'), /user\.(name|email)/);
  const head = git('rev-parse', 'HEAD');
  git('switch', '-qc', 'feature/existing');
  git('add', 'notes.txt');
  write(manifest, 'edited');
  const status = git('status', '--porcelain');
  setup();
  assert.equal(git('branch', '--show-current'), 'feature/existing');
  assert.equal(git('rev-parse', 'HEAD'), head);
  assert.equal(git('status', '--porcelain'), status);
});

void test('unborn main can start without changing existing Git settings', (t) => {
  const { setup, git, read } = starter(t);
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Original');
  const config = git('config', '--local', '--list');
  const original = read(manifest);
  setup();
  assert.equal(git('rev-list', '--count', 'HEAD'), '1');
  assert.equal(git('config', '--local', '--list'), config);
  setup('--manifest');
  assert.equal(read(manifest), original);
});

void test('changed content or a changed path list stops before git init', (t) => {
  const { setup, write, read, hasGit } = starter(t);
  write('read me.md', 'edited');
  assert.throws(() => setup(), /manifest/i);
  assert.equal(hasGit(), false);
  write('read me.md', 'starter\n');
  write('local.md', 'starter\n');
  write(manifest, read(manifest).replace('read me.md', 'local.md'));
  assert.throws(() => setup(), /manifest/i);
  assert.equal(hasGit(), false);
});

void test('a containing checkout cannot receive a nested repository or commit', (t) => {
  const { setup, parent, git, hasGit } = starter(t);
  git('-C', parent, 'init', '-q', '-b', 'main');
  assert.throws(() => setup(), /parent/i);
  assert.equal(hasGit(), false);
  assert.equal(git('-C', parent, 'ls-files'), '');
});

void test('unsafe paths and missing files cannot be included in the baseline', (t) => {
  const { setup, write, read, hasGit } = starter(t);
  const original = read(manifest);
  for (const path of ['../outside', '.env', '/outside', '.git/config', 'missing.txt']) {
    write(manifest, original.replace('read me.md', path));
    assert.throws(() => setup(), /Unsafe|Missing/);
    assert.equal(hasGit(), false);
  }
});

void test('do not adopt a different branch, staged files or orphaned history', (t) => {
  const { setup, git } = starter(t);
  git('init', '-q', '-b', 'other');
  assert.throws(() => setup(), /main/);
  git('branch', '-m', 'main');
  git('add', 'package.json');
  const before = git('ls-files', '--stage');
  assert.throws(() => setup(), /staged/i);
  assert.equal(git('ls-files', '--stage'), before);
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'Older work');
  git('branch', '-m', 'older');
  git('switch', '--orphan', 'main');
  git('restore', '--source=older', '--worktree', 'package.json');
  assert.throws(() => setup(), /history/i);
  assert.equal(git('ls-files'), '');
});
