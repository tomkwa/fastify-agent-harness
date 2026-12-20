import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const moduleURL = new URL('./publish.mjs', import.meta.url).href;
const fakeGH = `#!/usr/bin/env node
const fs = require('node:fs');
const assert = require('node:assert/strict');
const args = process.argv.slice(2);
assert.equal(process.env.FACTORY_GITEA_TOKEN, undefined);
assert.equal(process.env.OPENAI_API_KEY, undefined);
const file = process.env.FAKE_PR;
assert.deepEqual(args.slice(0, 4), ['api', '--hostname', 'github.com', '--method']);
if (args[4] === 'GET') {
  assert.equal(args[5], 'repos/org/project/pulls?state=all&per_page=100&head=org%3Afeature%2Fdiscounts');
  console.log(fs.existsSync(file) ? '[' + fs.readFileSync(file, 'utf8') + ']' : '[]');
} else {
  assert.deepEqual(args.slice(4), ['POST', 'repos/org/project/pulls', '--input', '-']);
  const data = JSON.parse(fs.readFileSync(0, 'utf8'));
  assert.equal(data.head, 'feature/discounts');
  assert.equal(data.base, 'main');
  const repo = {full_name: 'org/project'};
  const pr = JSON.stringify({...data, state:'open', number: 7, html_url:'https://github.com/org/project/pull/7',
    base:{ref:'main', sha:process.env.TEST_BASE, repo}, head:{ref:data.head, sha:process.env.TEST_HEAD, repo}});
  fs.writeFileSync(file, pr, {flag:'wx'});
  console.log(pr);
}`;

function setup(t) {
  const temp = mkdtempSync(join(tmpdir(), 'publish tests '));
  t.after(() => rmSync(temp, { force: true, recursive: true }));
  const env = {
    PATH: process.env.PATH, HOME: temp, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_ALLOW_PROTOCOL: 'file', FAKE_PR: join(temp, 'pr'), FACTORY_GITEA_TOKEN: 'test-secret', OPENAI_API_KEY: 'test-secret',
  };
  const git = (...args) => {
    const r = spawnSync('git', args, { env, cwd: temp, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trimEnd();
  };
  git('init', '-q', '--bare', 'remote');
  git('init', '-q', '-b', 'main', 'work');
  const cmd = (...args) => git('-C', 'work', ...args);
  cmd('config', 'user.name', 'Test');
  cmd('config', 'user.email', 'test@example.invalid');
  cmd('commit', '-qm', 'init', '--allow-empty');
  const base = cmd('rev-parse', 'HEAD');
  cmd('remote', 'add', 'origin', join(temp, 'remote'));
  cmd('push', '-q', 'origin', 'main');
  cmd('switch', '-qc', 'feature/discounts');
  writeFileSync(join(temp, 'work/file'), 'example');
  cmd('add', 'file');
  cmd('commit', '-qm', 'feature');
  const head = cmd('rev-parse', 'HEAD');
  const real = spawnSync('sh', ['-c', 'command -v git'], { env, encoding: 'utf8' }).stdout.trim();
  // Only mask URL discovery. All ref operations use the disposable bare repo over file transport.
  writeFileSync(join(temp, 'git'), `#!/bin/sh
if [ "$1" = remote ] && [ "$2" = get-url ]; then
  echo "https://github.com/org/project.git"
  if [ "$3" = --push ] && [ -n "$BAD_PUSH" ]; then echo "https://github.com/org/other.git"; fi
  exit 0
fi
exec "$LOCAL_GIT" "$@"
`, { mode: 0o700 });
  writeFileSync(join(temp, 'gh'), fakeGH, { mode: 0o700 });
  const invoke = (overrides = {}, extra = {}) => {
    const params = { id: 'discounts', base, title: 'Order $(touch BAD)', body: 'A\nB', provider: 'github', ...overrides };
    const r = spawnSync(process.execPath, ['--input-type=module', '-e',
      'import {publish} from ' + JSON.stringify(moduleURL) + ';console.log(JSON.stringify(await publish(JSON.parse(process.argv[1]))))',
      JSON.stringify(params)], {
      cwd: join(temp, 'work'), env: { ...env, LOCAL_GIT: real, PATH: temp + ':' + env.PATH, TEST_BASE: base, TEST_HEAD: head, ...extra },
      encoding: 'utf8', timeout: 10_000,
    });
    assert.doesNotMatch(r.stderr + r.stdout, /test-secret/);
    if (r.status !== 0) {
      throw new Error(r.stderr);
    }
    return JSON.parse(r.stdout);
  };
  return { cmd, invoke, temp, base, head };
}

void test('publish pushes one pinned commit, opens one PR and returns it on retry', (t) => {
  const { cmd, invoke, temp, head } = setup(t);
  const pr = { url: 'https://github.com/org/project/pull/7', number: 7, head, created: true };
  assert.deepEqual(invoke(), pr);
  assert.equal(cmd('ls-remote', 'origin', 'refs/heads/feature/discounts'), head + '\trefs/heads/feature/discounts');
  assert.deepEqual(invoke(), { ...pr, created: false });
  assert.equal(existsSync(join(temp, 'work/BAD')), false);
  assert.throws(() => invoke({ body: 'Changed' }), /different state/);
  cmd('commit', '-qm', 'extra', '--allow-empty');
  assert.throws(() => invoke(), /does not match/);
});

void test('publish stops before mutation on invalid input, dirty tree, wrong branch, push URL or base', (t) => {
  const { cmd, invoke, temp } = setup(t);
  assert.throws(() => invoke({ title: 'subject\nchanged' }), /single-line/);
  assert.throws(() => invoke({ id: '../other' }), /Invalid feature/);
  assert.throws(() => invoke({ provider: 'gitea' }), /loopback/);
  assert.throws(() => invoke({}, { BAD_PUSH: 'yes' }), /identical fetch/);
  writeFileSync(join(temp, 'work/new'), 'dirty');
  assert.throws(() => invoke(), /Clean the working tree/);
  cmd('add', 'new');
  assert.throws(() => invoke(), /Clean the working tree/);
  cmd('commit', '-qm', 'another');
  cmd('switch', '-q', 'main');
  assert.throws(() => invoke(), /Switch to feature/);
  cmd('commit', '-qm', 'base moved', '--allow-empty');
  cmd('push', '-q', 'origin', 'main');
  cmd('switch', '-q', 'feature/discounts');
  assert.throws(() => invoke(), /origin\/main changed/);
  assert.equal(cmd('ls-remote', 'origin', 'refs/heads/feature/discounts'), '');
  assert.equal(existsSync(join(temp, 'pr')), false);
});
