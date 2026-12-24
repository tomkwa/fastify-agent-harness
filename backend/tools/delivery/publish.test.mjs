import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const moduleURL = new URL('./publish.mjs', import.meta.url).href;
// A tiny server: the PR text lives in FAKE_PR, its head is whatever the disposable remote holds.
const fakeGH = `#!/usr/bin/env node
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const args = process.argv.slice(2);
assert.equal(process.env.FACTORY_GITEA_TOKEN, undefined);
assert.equal(process.env.OPENAI_API_KEY, undefined);
const file = process.env.FAKE_PR;
const remote = (ref) => execFileSync(process.env.LOCAL_GIT, ['-C', process.env.REMOTE, 'rev-parse', ref], { encoding: 'utf8' }).trim();
const repo = { full_name: 'org/project' };
const read = () => ({ state: 'open', number: 7, html_url: 'https://github.com/org/project/pull/7', ...JSON.parse(fs.readFileSync(file, 'utf8')),
  base: { ref: 'main', repo }, head: { ref: 'feature/discounts', sha: remote('feature/discounts'), repo } });
const live = JSON.parse(process.env.LIVE || '{}');
if (args[1] === 'graphql') {
  const merged = JSON.parse(fs.readFileSync(file, 'utf8')).merged;
  const run = { databaseId: 9, event: 'pull_request', file: { path: '.github/workflows/quality.yml' } };
  const check = (name) => ({ __typename: 'CheckRun', databaseId: 1, name, status: 'COMPLETED', conclusion: 'SUCCESS', detailsUrl: 'url', checkSuite: { workflowRun: run } });
  const nodes = live.checks || [check('verify'), check('factory'), { ...check('graph'), conclusion: 'SKIPPED' }];
  console.log(JSON.stringify({ data: { repository: { squashMergeAllowed: true, mergeCommitAllowed: true, mergeQueue: live.queue || null, pullRequests: { nodes: [{
    number: 7, url: 'https://github.com/org/project/pull/7', state: merged ? 'MERGED' : 'OPEN', isDraft: false, mergeable: 'MERGEABLE',
    headRefOid: remote('feature/discounts'), isCrossRepository: false, mergeCommit: merged ? { oid: 'squash' } : null,
    reviewDecision: live.decision || null, mergeStateStatus: 'CLEAN', autoMergeRequest: null, reviews: { totalCount: 0, nodes: [] },
    latestOpinionatedReviews: { pageInfo: { hasNextPage: false }, nodes: live.reviews || [] }, reviewThreads: { pageInfo: { hasNextPage: false }, nodes: live.threads || [] },
    comments: { totalCount: live.comments || 0, nodes: [] }, commits: { nodes: [{ commit: { statusCheckRollup: nodes.length ? { contexts: { pageInfo: { hasNextPage: false }, nodes } } : null } }] },
  }] } } } }));
} else {
  assert.deepEqual(args.slice(0, 4), ['api', '--hostname', 'github.com', '--method']);
  const [method, endpoint] = args.slice(4);
  if (method === 'PUT') {
    assert.equal(endpoint, 'repos/org/project/pulls/7/merge');
    assert.deepEqual(JSON.parse(fs.readFileSync(0, 'utf8')), { sha: remote('feature/discounts'), merge_method: 'squash' });
    fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), merged: true }));
    console.log('{}');
  } else if (method === 'GET' && endpoint !== 'repos/org/project/pulls/7') {
    assert.equal(endpoint, 'repos/org/project/pulls?state=all&per_page=100&head=org%3Afeature%2Fdiscounts');
    console.log(JSON.stringify(fs.existsSync(file) ? [read()] : []));
  } else {
    if (method !== 'GET') {
      const data = JSON.parse(fs.readFileSync(0, 'utf8'));
      assert.deepEqual(args.slice(6), ['--input', '-']);
      assert.equal(endpoint, 'repos/org/project/pulls' + (method === 'PATCH' ? '/7' : ''));
      if (method === 'POST') { assert.equal(data.head, 'feature/discounts'); assert.equal(data.base, 'main'); }
      fs.writeFileSync(file, JSON.stringify({ title: data.title, body: data.body }), { flag: method === 'POST' ? 'wx' : 'w' });
    }
    console.log(JSON.stringify(read()));
  }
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
  const invoke = (overrides = {}, extra = {}, call = 'publish') => {
    const params = { id: 'discounts', base, title: 'Order $(touch BAD)', body: 'A\nB', provider: 'github', ...overrides };
    const r = spawnSync(process.execPath, ['--input-type=module', '-e',
      'import * as api from ' + JSON.stringify(moduleURL) + ';console.log(JSON.stringify(await api.' + call + '(JSON.parse(process.argv[1]))))',
      JSON.stringify(params)], {
      cwd: join(temp, 'work'), env: { ...env, LOCAL_GIT: real, PATH: temp + ':' + env.PATH, REMOTE: join(temp, 'remote'), ...extra },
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
});

void test('publish moves its PR forward after a repair and never over foreign commits or text', (t) => {
  const { cmd, invoke, temp } = setup(t);
  const doc = (body) => {
    mkdirSync(join(temp, 'work/.features/discounts'), { recursive: true });
    writeFileSync(join(temp, 'work/.features/discounts/PR.md'), '# Discounts\n\n' + body + '\n');
    cmd('add', '.');
    cmd('commit', '-qm', body);
    return { title: 'Discounts', body };
  };
  const first = doc('First');
  invoke(first);
  const second = doc('Second');
  const head = cmd('rev-parse', 'HEAD');
  assert.deepEqual(invoke(second), { url: 'https://github.com/org/project/pull/7', number: 7, head, created: false });
  assert.equal(JSON.parse(readFileSync(join(temp, 'pr'), 'utf8')).body, 'Second');
  // Someone put the older text back on purpose.
  writeFileSync(join(temp, 'pr'), JSON.stringify(first));
  assert.throws(() => invoke(second), /edited on the server/);

  writeFileSync(join(temp, 'pr'), JSON.stringify({ ...second, body: 'Edited by a colleague' }));
  const third = doc('Third');
  assert.throws(() => invoke(third), /edited on the server/);
  assert.match(cmd('ls-remote', 'origin', 'refs/heads/feature/discounts'), new RegExp('^' + head));

  // Interrupted between the text update and the push: the new text is already ours.
  writeFileSync(join(temp, 'pr'), JSON.stringify(third));
  assert.equal(invoke(third).head, cmd('rev-parse', 'HEAD'));

  const published = cmd('rev-parse', 'HEAD');
  const fourth = doc('Fourth');
  cmd('switch', '-q', '--detach', published);
  cmd('commit', '-qm', 'colleague', '--allow-empty');
  const foreign = cmd('rev-parse', 'HEAD');
  cmd('push', '-q', 'origin', 'HEAD:refs/heads/feature/discounts');
  cmd('switch', '-q', 'feature/discounts');
  assert.throws(() => invoke(fourth), /does not contain/);
  assert.match(cmd('ls-remote', 'origin', 'refs/heads/feature/discounts'), new RegExp('^' + foreign));
});

const check = (name, conclusion, status = 'COMPLETED', databaseId = 1, path = '.github/workflows/quality.yml', run = 9) => ({
  __typename: 'CheckRun', databaseId, name, status, conclusion, detailsUrl: 'url', checkSuite: { app: { slug: 'github-actions' }, workflowRun: { databaseId: run, event: 'pull_request', file: { path } } },
});

const status = (context) => ({ __typename: 'StatusContext', context, state: 'SUCCESS' });

void test('ready needs both named checks, and any failure, objection or new main blocks', (t) => {
  const { cmd, invoke } = setup(t);
  const ready = (live = {}) => invoke({}, { LIVE: JSON.stringify(live) }, 'ready');
  const good = [check('verify', 'SUCCESS'), check('factory', 'SUCCESS')];
  invoke();
  assert.equal(ready().state, 'ready');
  assert.deepEqual(ready({ checks: [] }).waiting, ['Check not reported: verify', 'Check not reported: factory']);
  assert.equal(ready({ checks: [good[0]] }).state, 'waiting');
  assert.equal(ready({ checks: [...good, check('scan', null, 'IN_PROGRESS')] }).state, 'waiting');
  assert.equal(ready({ checks: [...good, check('scan', 'FAILURE')] }).state, 'blocked');
  assert.equal(ready({ checks: [good[0], check('factory', 'SKIPPED')] }).state, 'blocked');
  assert.equal(ready({ checks: [...good, { __typename: 'StatusContext', context: 'deploy', state: 'ERROR' }] }).state, 'blocked');
  // A green rerun replaces the failed attempt, in either order. Look-alikes from elsewhere never count.
  const failed = check('verify', 'FAILURE');
  const rerun = check('verify', 'SUCCESS', 'COMPLETED', 2);
  assert.equal(ready({ checks: [failed, rerun, good[1]] }).state, 'ready');
  assert.equal(ready({ checks: [rerun, failed, good[1]] }).state, 'ready');
  assert.equal(ready({ checks: [status('verify'), status('factory')] }).state, 'waiting');
  assert.equal(ready({ checks: [good[1], check('verify', 'SUCCESS', 'COMPLETED', 1, 'other.yml')] }).state, 'waiting');
  // An older run of our workflow cannot lend its result, and one app's success cannot hide another app's failure.
  const path = '.github/workflows/quality.yml';
  assert.deepEqual(ready({ checks: [good[1], check('verify', 'SUCCESS', 'COMPLETED', 3, path, 10)] }).waiting, ['Check not reported: factory']);
  assert.equal(ready({ checks: [...good, { ...check('scan', 'FAILURE'), checkSuite: { app: { slug: 'a' } } }, { ...check('scan', 'SUCCESS', 'COMPLETED', 2), checkSuite: { app: { slug: 'b' } } }] }).state, 'blocked');
  assert.match(ready({ comments: 51 }).warning, /Older feedback/);
  assert.equal(ready({ decision: 'REVIEW_REQUIRED' }).state, 'waiting');
  assert.equal(ready({ queue: { id: 'q' } }).state, 'blocked');
  assert.equal(ready({ reviews: [{ state: 'CHANGES_REQUESTED', author: { login: 'a' } }] }).state, 'blocked');
  assert.equal(ready({ threads: [{ isResolved: false, comments: { nodes: [{ url: 'u' }] } }] }).state, 'blocked');
  cmd('switch', '-q', 'main');
  cmd('commit', '-qm', 'moved', '--allow-empty');
  cmd('push', '-q', 'origin', 'main');
  cmd('switch', '-q', 'feature/discounts');
  assert.match(ready().blocked[0], /main moved/);
});

const approved = { to: 'merge', repo: 'org/project' };
const elsewhere = [{ to: 'local' }, { to: 'merge', repo: 'org/other' }];

void test('publish sends nothing when the approved SPEC names another destination', (t) => {
  const { cmd, invoke } = setup(t);
  for (const delivery of elsewhere) {
    assert.throws(() => invoke({ delivery }), /does not deliver to org\/project/);
  }
  assert.equal(cmd('ls-remote', 'origin', 'refs/heads/feature/discounts'), '');
  assert.equal(invoke({ delivery: { to: 'pull request', repo: 'org/project' } }).created, true);
});

for (const [consent, given] of [['an approved SPEC', { delivery: approved }], ['a fresh yes', { consent: '--confirmed' }]]) {
  void test('merge needs a ready PR, the reviewed commit and ' + consent, (t) => {
    const { invoke, head } = setup(t);
    const merge = (params, live = {}) => invoke({ sha: head, ...params }, { LIVE: JSON.stringify(live) }, 'merge');
    invoke();
    for (const delivery of [undefined, { to: 'pull request', repo: 'org/project' }, ...elsewhere]) {
      assert.throws(() => merge({ delivery }), /show this commit, ask/);
    }
    assert.throws(() => merge({ ...given, sha: 'a'.repeat(40) }), /ask again/);
    assert.throws(() => merge(given, { checks: [] }), /Not ready/);
    assert.equal(invoke({}, {}, 'ready').state, 'ready');
    assert.deepEqual(merge(given).mergeCommit, 'squash');
    assert.equal(merge(given).state, 'merged');
    assert.throws(() => merge({ ...given, sha: 'a'.repeat(40) }), /another commit/);
  });
}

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
