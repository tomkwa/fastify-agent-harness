// Check the commits being pushed, not whatever is on disk right now.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { git, root } from './files.mjs';

// Git exports GIT_DIR and friends to hooks. They would redirect commands in the clean checkout.
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_') || key.startsWith('GIT_CONFIG')));
function run(cwd, command, ...args) {
  const result = spawnSync(command, args, { cwd, env, stdio: ['ignore', 'inherit', 'inherit'] });
  if (result.error || result.status !== 0) {
    throw result.error ?? new Error('Failed: ' + command + ' ' + args[0]);
  }
}

// One line per ref: <local ref> <local oid> <remote ref> <remote oid>. A deletion has a zero local oid.
const input = process.stdin.isTTY ? '' : readFileSync(0, 'utf8');
// A blocked/<id> branch keeps unfinished work for a draft PR. CI shows it red.
const pushed = input.split('\n').filter(Boolean).map((line) => line.split(' ')).filter(([, , ref]) => !ref.startsWith('refs/heads/blocked/'));
const oids = pushed.map(([, oid]) => oid).filter((oid) => !/^0+$/.test(oid));
const commits = new Set(oids.map((oid) => git('rev-parse', '--verify', oid + '^{commit}').trim()));
const onDisk = git('status', '--porcelain') ? undefined : git('rev-parse', 'HEAD').trim();
try {
  if (!input.trim()) {
    run(root, 'pnpm', 'check');
  }
  for (const commit of commits) {
    if (commit === onDisk) {
      run(root, 'pnpm', 'check');
      continue;
    }
    process.stderr.write('Files on disk differ from ' + commit.slice(0, 12) + '. Checking that commit in a clean checkout.\n');
    const dir = mkdtempSync(join(tmpdir(), 'pre-push-'));
    try {
      run(root, 'git', 'clone', '--quiet', '--no-checkout', '--', root, dir);
      run(dir, 'git', 'checkout', '--quiet', '--detach', commit);
      if (existsSync(join(dir, 'pnpm-lock.yaml'))) {
        run(dir, 'pnpm', 'install', '--frozen-lockfile', '--prefer-offline', '--silent');
      }
      run(dir, 'pnpm', 'check');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
} catch (error) {
  process.stderr.write('Push stopped. ' + error.message + '\n');
  process.exitCode = 1;
}
