import { spawnSync } from 'node:child_process';
import { setTimeout } from 'node:timers/promises';
import { ancestor } from './repository.mjs';

const local = 'http://127.0.0.1:32681';
const github = /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([a-zA-Z0-9][a-zA-Z0-9-]{0,38})\/([a-zA-Z0-9_.-]{1,100}?)(?:\.git)?$/;

function requireThat(ok, message) {
  if (!ok) {
    throw new Error('[PR] ' + message);
  }
}

// Never echo request bodies, remote URLs, client error output or authentication headers.
function command(name, args, input) {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GH_PROMPT_DISABLED: '1' };
  delete env.FACTORY_GITEA_TOKEN;
  delete env.GITEA_TOKEN;
  delete env.OPENAI_API_KEY;
  const r = spawnSync(name, args, { env, input, encoding: 'utf8', timeout: 180_000, maxBuffer: 8_388_608 });
  requireThat(!r.error && r.status === 0, name + ' ' + args[0] + ' failed. Check refs, credentials and hooks.');
  return r.stdout.trimEnd();
}

const git = (...args) => command('git', args);
function destination(provider) {
  const source = git('remote', 'get-url', '--all', 'origin');
  const target = git('remote', 'get-url', '--push', '--all', 'origin');
  requireThat(source === target && !/[\r\n]/.test(target), 'Use one identical fetch and push URL.');
  if (provider === 'gitea') {
    requireThat(target === local + '/starter/demo.git', 'Gitea is restricted to the loopback test repository.');
    requireThat(process.env.FACTORY_GITEA_TOKEN, 'Missing FACTORY_GITEA_TOKEN.');
    return { host: local, repo: 'starter/demo' };
  }
  const match = github.exec(target);
  requireThat(provider === 'github' && match && !/^\.{1,2}$/.test(match[2]), 'Expected a github.com origin.');
  return { host: 'https://github.com', repo: match[1] + '/' + match[2] };
}

async function request(host, endpoint, data, method = data ? 'POST' : 'GET') {
  const body = JSON.stringify(data);
  let raw;
  if (host === local) {
    const response = await fetch(local + '/api/v1/' + endpoint, {
      method,
      headers: { Authorization: 'token ' + process.env.FACTORY_GITEA_TOKEN, 'Content-Type': 'application/json' },
      body,
      signal: AbortSignal.timeout(20_000),
      redirect: 'error',
    });
    requireThat(response.ok, 'Gitea returned HTTP ' + response.status);
    raw = await response.text();
  } else {
    const args = ['api', '--hostname', 'github.com', '--method', method, endpoint];
    raw = command('gh', data ? [...args, '--input', '-'] : args, body);
  }
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error('[PR] Invalid API response.');
  }
}

function snapshot(branch, base) {
  requireThat(git('branch', '--show-current') === branch, 'Switch to ' + branch + '.');
  requireThat(!git('status', '--porcelain', '--untracked-files=all', '--ignore-submodules=none'), 'Commit reviewed changes first. Clean the working tree and index.');
  const head = git('rev-parse', 'HEAD');
  requireThat(head !== base && git('merge-base', base, head) === base, 'Expected a change based on the approved base.');
  return head;
}

function push(head, branch) {
  // Pin the reviewed commit, never push a moving HEAD, tags or a wildcard refspec. Never force.
  git('-c', 'http.followRedirects=false', '-c', 'remote.origin.mirror=false', 'push', '--no-follow-tags',
    '--recurse-submodules=no', 'origin', head + ':refs/heads/' + branch);
}
const remoteMain = () => git('-c', 'http.followRedirects=false', 'ls-remote', '--refs', 'origin', 'refs/heads/main').split('\t')[0];

function remoteBranch(branch, base) {
  const prefix = 'refs/heads/';
  const output = git('-c', 'http.followRedirects=false', 'ls-remote', '--refs', 'origin', prefix + 'main', prefix + branch);
  const refs = new Map(output.split('\n').map((line) => line.split('\t').reverse()));
  requireThat(refs.get(prefix + 'main') === base, 'origin/main changed. Update the base and review again.');
  return refs.get(prefix + branch);
}

export function parsePR(doc) {
  const text = doc.trim();
  const cut = text.indexOf('\n');
  return { title: text.slice(2, cut).trim(), body: text.slice(cut).trim() };
}
const sameText = (pr, text) => pr.title === text.title && pr.body?.replaceAll('\r\n', '\n').trimEnd() === text.body.trimEnd();
// Called only after the factory verifies the review chain and receives explicit publication consent.
// Run it again after a reviewed repair. It only ever moves the branch forward, never rewrites it.
export async function publish({ id, base, title, body, provider, delivery }) {
  requireThat(typeof id === 'string' && /^[a-z][a-z0-9-]{0,47}$/.test(id) &&
    typeof base === 'string' && /^[a-f0-9]{40}$/.test(base), 'Invalid feature or base.');
  requireThat(typeof title === 'string' && title.trim() && title.length <= 200 && !/[\r\n]/.test(title), 'Expected a single-line title.');
  requireThat(typeof body === 'string' && body.trim() && body.length <= 60_000 && ![body, title].some((value) => value.includes('\0')), 'Invalid PR text.');
  const branch = 'feature/' + id;
  const head = snapshot(branch, base);
  const { host, repo } = destination(provider);
  requireThat(!delivery || host === local || delivery.repo === repo, 'The approved SPEC does not deliver to ' + repo + '. Nothing was sent.');
  const endpoint = 'repos/' + repo + '/pulls';
  const ref = encodeURIComponent(repo.split('/')[0] + ':' + branch);
  const query = host === local ? 'limit=50&page=1' : 'per_page=100&head=' + ref;
  const pulls = await request(host, endpoint + '?state=all&' + query);
  requireThat(Array.isArray(pulls) && pulls.length < (host === local ? 50 : 100), 'Too many PRs to check safely.');
  const matches = pulls.filter((pr) => pr.head?.ref === branch);
  requireThat(matches.length <= 1, 'Multiple PRs already reference this branch.');
  const existing = matches[0];
  const text = { title, body };
  const inspect = (pr, sha) => {
    requireThat(
      pr?.state === 'open' && Number.isSafeInteger(pr.number) && pr.number > 0 &&
      pr.base?.repo?.full_name === repo && pr.head?.repo?.full_name === repo &&
      pr.base.ref === 'main' && pr.head.ref === branch && pr.head.sha === sha,
      'PR has a different state, target or head. Inspect it manually.',
    );
    const url = host + '/' + repo + (host === local ? '/pulls/' : '/pull/') + pr.number;
    requireThat(pr.html_url === url, 'Unexpected PR URL.');
    return url;
  };
  const result = (pr) => {
    const url = inspect(pr, head);
    requireThat(sameText(pr, text), 'PR has a different description. Inspect it manually.');
    return { url, number: pr.number, head, created: !existing };
  };
  const remote = remoteBranch(branch, base);
  requireThat(snapshot(branch, base) === head, 'Local changes detected during publication.');
  if (existing) {
    const pull = endpoint + '/' + existing.number;
    // The list may be stale. Decide on the PR as it is now.
    let pr = host === local ? existing : await request(host, pull);
    inspect(pr, remote);
    requireThat(!pr.auto_merge, 'Auto-merge is on. Turn it off before changing this PR.');
    requireThat(remote === head || (host !== local && ancestor(remote, head)),
      'The PR branch has a commit this checkout does not contain. Fetch it, review it and never overwrite it.');
    if (!sameText(pr, text)) {
      // Text first, push second: after an interruption the PR still holds the text of one of these two commits.
      const path = '.features/' + id + '/PR.md';
      requireThat(host !== local && sameText(pr, parsePR(git('show', remote + ':' + path))),
        'The PR description was edited on the server. Merge that edit into PR.md by hand first.');
      pr = await request(host, pull, text, 'PATCH');
      inspect(pr, remote);
    }
    if (remote !== head) {
      push(head, branch);
      // The server updates the PR shortly after the push.
      for (let i = 0; i < 10 && pr.head?.sha !== head; i++) {
        await setTimeout(2000);
        pr = await request(host, pull);
      }
    }
    return result(pr);
  }
  requireThat(!remote || remote === head, 'Remote feature branch already exists with different content.');
  if (!remote) {
    push(head, branch);
  }
  requireThat(remoteBranch(branch, base) === head && snapshot(branch, base) === head, 'Check published branch before creating a PR.');
  return result(await request(host, endpoint, { title, body, head: branch, base: 'main' }));
}

const query = `query($owner:String!,$name:String!,$branch:String!){repository(owner:$owner,name:$name){
  squashMergeAllowed mergeCommitAllowed mergeQueue(branch:"main"){id}
  pullRequests(headRefName:$branch,baseRefName:"main",last:1){nodes{
    number url state isDraft mergeable headRefOid isCrossRepository mergeCommit{oid}
    reviewDecision mergeStateStatus autoMergeRequest{enabledAt}
    latestOpinionatedReviews(first:100){pageInfo{hasNextPage} nodes{state author{login}}}
    reviews(last:50){totalCount nodes{url author{login}}}
    reviewThreads(first:100){pageInfo{hasNextPage} nodes{isResolved comments(first:1){nodes{url}}}}
    comments(last:50){totalCount nodes{url author{login}}}
    commits(last:1){nodes{commit{statusCheckRollup{contexts(first:100){pageInfo{hasNextPage} nodes{__typename
      ... on CheckRun{databaseId name status conclusion detailsUrl checkSuite{app{slug} workflowRun{databaseId event file{path}}}} ... on StatusContext{context state targetUrl}}}}}}}
  }}}}`;
const required = ['verify', 'factory'];
const workflow = '.github/workflows/quality.yml';
const said = (kind, list) => list.nodes.map((c) => ({ kind, author: c.author?.login, url: c.url }));
const passing = new Set(['SUCCESS', 'SKIPPED', 'NEUTRAL']);

// Live state of the PR for the reviewed commit. Private repositories may have no branch protection,
// so an absent check counts as missing, never as passed.
export function ready({ id, base }) {
  const branch = 'feature/' + id;
  const head = snapshot(branch, base);
  const { repo } = destination('github');
  const [owner, name] = repo.split('/');
  const reply = command('gh', ['api', 'graphql', '--hostname', 'github.com', '-f', 'query=' + query, '-f', 'owner=' + owner, '-f', 'name=' + name, '-f', 'branch=' + branch]);
  const { pullRequests, mergeQueue, ...allowed } = JSON.parse(reply).data.repository;
  const pr = pullRequests.nodes[0];
  requireThat(pr && !pr.isCrossRepository, 'No PR for ' + branch + '. Publish first.');
  const view = { number: pr.number, url: pr.url, head: pr.headRefOid };
  if (pr.state !== 'OPEN') {
    const warning = pr.headRefOid === head ? {} : { warning: 'This is not the reviewed commit ' + head + '. Tell the user before going on.' };
    return { ...view, state: pr.state.toLowerCase(), mergeCommit: pr.mergeCommit?.oid, ...warning };
  }
  const blocked = [];
  const waiting = [];
  const block = (bad, why) => bad && blocked.push(why);
  block(pr.headRefOid !== head, 'The PR head is not the reviewed commit ' + head + '.');
  block(remoteMain() !== base, 'main moved. Merge it into the branch, run pnpm factory rebase ' + id + ' and continue with run.');
  block(pr.isDraft, 'The PR is a draft.');
  block(pr.mergeable === 'CONFLICTING', 'The PR conflicts with main.');
  block(pr.autoMergeRequest || mergeQueue, 'Auto-merge or a merge queue is on. Merge this PR by hand.');
  const wait = (yes, why) => yes && waiting.push(why);
  wait(pr.mergeable === 'UNKNOWN', 'GitHub has not computed mergeability yet.');
  wait(pr.reviewDecision === 'REVIEW_REQUIRED', 'The repository requires an approval from a person.');
  wait(pr.mergeStateStatus === 'BLOCKED', 'Repository rules do not allow the merge yet.');
  const contexts = pr.commits.nodes[0].commit.statusCheckRollup?.contexts;
  const latest = new Map();
  const nodes = (contexts?.nodes ?? []).map((c) => {
    const run = c.checkSuite?.workflowRun;
    const ours = run?.event === 'pull_request' && run.file?.path === workflow ? run.databaseId : 0;
    return c.__typename === 'CheckRun'
      ? { name: c.name, result: c.status === 'COMPLETED' ? c.conclusion : 'PENDING', url: c.detailsUrl, order: c.databaseId, ours, source: [c.checkSuite?.app?.slug, run?.event, run?.file?.path] }
      : { name: c.context, result: c.state === 'EXPECTED' ? 'PENDING' : c.state, url: c.targetUrl, order: 0, ours, source: ['status'] };
  });
  // Only the newest run of our workflow counts. Elsewhere a rerun replaces the earlier attempt from the same source.
  const newest = Math.max(0, ...nodes.map((c) => c.ours));
  for (const check of nodes.filter((c) => !c.ours || c.ours === newest)) {
    const key = [check.name, ...check.source].join('\n');
    if (!(latest.get(key)?.order > check.order)) {
      latest.set(key, check);
    }
  }
  const checks = [...latest.values()];
  for (const { name: check, result, url } of checks) {
    if (result === 'PENDING') {
      waiting.push('Check running: ' + check);
    } else {
      block(!passing.has(result), 'Check ' + result.toLowerCase() + ': ' + check + ' ' + url);
    }
  }
  for (const check of required) {
    const found = checks.find((c) => c.name === check && c.ours);
    wait(!found, 'Check not reported: ' + check);
    block(['SKIPPED', 'NEUTRAL'].includes(found?.result), 'Check did not run: ' + check);
  }
  for (const review of pr.latestOpinionatedReviews.nodes) {
    block(review.state === 'CHANGES_REQUESTED', 'Changes requested by ' + review.author?.login + '.');
  }
  for (const thread of pr.reviewThreads.nodes) {
    block(!thread.isResolved, 'Unresolved thread ' + thread.comments.nodes[0]?.url);
  }
  block([contexts, pr.reviewThreads, pr.latestOpinionatedReviews].some((list) => list?.pageInfo.hasNextPage), 'Too many checks, threads or reviews to verify. Inspect them manually.');
  const state = blocked.length ? 'blocked' : waiting.length ? 'waiting' : 'ready';
  return {
    ...view, state, blocked, waiting, checks: checks.map(({ name: check, result, url }) => ({ name: check, result, url })),
    feedback: [...said('comment', pr.comments), ...said('review', pr.reviews)], allowed,
    ...([pr.comments, pr.reviews].some((list) => list.totalCount > list.nodes.length) && { warning: 'Older feedback is not listed. Read it on the PR.' }),
  };
}

// `sha` is the reviewed commit. Without a merge in the approved SPEC the user has to see it first.
export async function merge({ id, base, sha, consent, delivery }) {
  requireThat(consent === '--confirmed' || (delivery?.to === 'merge' && delivery.repo === destination('github').repo),
    'The approved SPEC does not deliver by merging into this repository. After green checks show this commit, ask, and pass --confirmed after a yes.');
  const before = ready({ id, base });
  if (before.state === 'merged') {
    requireThat(before.head === sha, 'Already merged by someone else at another commit, ' + before.head + '.');
    return before;
  }
  requireThat(before.state === 'ready', 'Not ready. ' + [...(before.blocked ?? []), ...(before.waiting ?? [])].join(' '));
  requireThat(before.head === sha, 'The PR is now at ' + before.head + '. Show that version and ask again.');
  const { host, repo } = destination('github');
  const method = before.allowed.squashMergeAllowed ? 'squash' : before.allowed.mergeCommitAllowed ? 'merge' : 'rebase';
  // This endpoint merges exactly this commit now or fails. `gh pr merge` may schedule a later merge instead.
  await request(host, 'repos/' + repo + '/pulls/' + before.number + '/merge', { sha, merge_method: method }, 'PUT');
  const after = ready({ id, base });
  requireThat(after.state === 'merged' && after.number === before.number && after.head === sha, 'GitHub does not report the merge yet. Check ' + before.url);
  return after;
}
