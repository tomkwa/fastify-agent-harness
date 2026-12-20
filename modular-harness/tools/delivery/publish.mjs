import { spawnSync } from 'node:child_process';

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

async function request(host, endpoint, data) {
  const method = data ? 'POST' : 'GET';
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

function remoteBranch(branch, base) {
  const prefix = 'refs/heads/';
  const output = git('-c', 'http.followRedirects=false', 'ls-remote', '--refs', 'origin', prefix + 'main', prefix + branch);
  const refs = new Map(output.split('\n').map((line) => line.split('\t').reverse()));
  requireThat(refs.get(prefix + 'main') === base, 'origin/main changed. Update the base and review again.');
  return refs.get(prefix + branch);
}

// Called only after the factory verifies the review chain and receives explicit publication consent.
export async function publish({ id, base, title, body, provider }) {
  requireThat(typeof id === 'string' && /^[a-z][a-z0-9-]{0,47}$/.test(id) &&
    typeof base === 'string' && /^[a-f0-9]{40}$/.test(base), 'Invalid feature or base.');
  requireThat(typeof title === 'string' && title.trim() && title.length <= 200 && !/[\r\n]/.test(title), 'Expected a single-line title.');
  requireThat(typeof body === 'string' && body.trim() && body.length <= 60_000 && ![body, title].some((value) => value.includes('\0')), 'Invalid PR text.');
  const branch = 'feature/' + id;
  const head = snapshot(branch, base);
  const { host, repo } = destination(provider);
  const endpoint = 'repos/' + repo + '/pulls';
  const ref = encodeURIComponent(repo.split('/')[0] + ':' + branch);
  const query = host === local ? 'limit=50&page=1' : 'per_page=100&head=' + ref;
  const pulls = await request(host, endpoint + '?state=all&' + query);
  requireThat(Array.isArray(pulls) && pulls.length < (host === local ? 50 : 100), 'Too many PRs to check safely.');
  const matches = pulls.filter((pr) => pr.head?.ref === branch);
  requireThat(matches.length <= 1, 'Multiple PRs already reference this branch.');
  const existing = matches[0];
  const check = (pr) => {
    requireThat(
      pr?.state === 'open' && Number.isSafeInteger(pr.number) && pr.number > 0 &&
      pr.base?.repo?.full_name === repo && pr.head?.repo?.full_name === repo &&
      pr.base.ref === 'main' && pr.base.sha === base && pr.head.ref === branch && pr.head.sha === head &&
      pr.title === title && pr.body?.trimEnd() === body.trimEnd(),
      'PR has a different state, target, head or description. Inspect it manually.',
    );
    const url = host + '/' + repo + (host === local ? '/pulls/' : '/pull/') + pr.number;
    requireThat(pr.html_url === url, 'Unexpected PR URL.');
    return { url, number: pr.number, head, created: !existing };
  };
  const remote = remoteBranch(branch, base);
  requireThat(snapshot(branch, base) === head, 'Local changes detected during publication.');
  if (existing) {
    requireThat(remote === head, 'Existing PR does not match the reviewed branch.');
    return check(existing);
  }
  requireThat(!remote || remote === head, 'Remote feature branch already exists with different content.');
  if (!remote) {
    // Pin the reviewed commit, never push a moving HEAD, tags or a wildcard refspec.
    git('-c', 'http.followRedirects=false', '-c', 'remote.origin.mirror=false', 'push', '--no-follow-tags',
      '--recurse-submodules=no', 'origin', head + ':refs/heads/' + branch);
  }
  requireThat(remoteBranch(branch, base) === head && snapshot(branch, base) === head, 'Check published branch before creating a PR.');
  return check(await request(host, endpoint, { title, body, head: branch, base: 'main' }));
}
