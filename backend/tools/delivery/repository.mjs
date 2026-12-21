import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { digest, ensure, keys, validName } from './protocol.mjs';

export const git = (...args) =>
  execFileSync('git', args, {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
export function file(path, limit = 100_000) {
  const stat = lstatSync(path);
  ensure(
    stat.isFile() && stat.nlink === 1 && realpathSync(path) === resolve(path) && stat.size <= limit,
    'Rejecting a linked, non-regular or oversized file.',
  );
  return readFileSync(path, 'utf8');
}
export const readJSON = (path) => JSON.parse(file(path, 5_000_000));
export const save = (path, value) => {
  const temp = path + '.' + process.pid + '.tmp';
  writeFileSync(temp, JSON.stringify(value, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  renameSync(temp, path);
};
export const ancestor = (a, b) => spawnSync('git', ['merge-base', '--is-ancestor', a, b]).status === 0;
const mainRefs = new Set(['refs/heads/main', 'refs/remotes/origin/main']);
const mainCommits = () =>
  git('for-each-ref', '--format=%(refname) %(objectname)', ...mainRefs)
    .trim()
    .split('\n')
    .map((line) => line.split(' '))
    .filter(([ref]) => mainRefs.has(ref))
    .map(([, sha]) => sha);

// `root` is config.json, the immutable root of the ledger. `config.base` is the current base:
// the root base, or the main commit recorded in base.json by `pnpm factory rebase`.
export function configOf(id, rebasing = false) {
  ensure(validName(id), 'Invalid ID. Use a short lowercase slug like order-discounts.');
  const folder = '.features/' + id;
  const root = readJSON(folder + '/config.json');
  ensure(
    (keys(root, 'id base risk') ||
      (keys(root, 'id base risk evidence') && ['proof', 'legacy'].includes(root.evidence))) &&
      root.id === id &&
      typeof root.base === 'string' &&
      /^[a-f0-9]{40,64}$/.test(root.base) &&
      ['standard', 'high'].includes(root.risk),
    'Invalid config.',
  );
  const mains = mainCommits();
  let { base } = root;
  if (existsSync(folder + '/base.json')) {
    const recorded = readJSON(folder + '/base.json');
    ensure(
      keys(recorded, 'base') && /^[a-f0-9]{40,64}$/.test(recorded.base) && ancestor(base, recorded.base) &&
        ancestor(recorded.base, 'HEAD') && (!mains.length || mains.some((main) => ancestor(recorded.base, main))),
      'Invalid base.json. Only pnpm factory rebase ' + id + ' records a commit of main.',
    );
    base = recorded.base;
  }
  git('merge-base', '--is-ancestor', base, 'HEAD');
  ensure(!git('ls-tree', base, '--', folder), 'Use a fresh ID for this feature.');
  // Without this, main's changes would be reviewed and proved as part of this feature.
  const moved = mains.filter((main) => main !== base && ancestor(base, main) && ancestor(main, 'HEAD'));
  // Only `rebasing` callers see this state; the hooks read it to name the rebase.
  const behind = !moved.every((main) => git('ls-tree', main, '--', folder));
  ensure(
    rebasing || !behind,
    'Main moved into this branch after its recorded base. Run pnpm factory rebase ' + id + '.',
  );
  return { folder, config: { ...root, base }, root, moved, behind };
}

// A merge in progress that brings in exactly main or origin/main. Its commit cannot complete the
// feature: pnpm factory rebase records the new base afterwards, and needs this commit to do it.
export function mergingMain() {
  const path = git('rev-parse', '--git-path', 'MERGE_HEAD').trim();
  const heads = existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter(Boolean) : [];
  const mains = mainCommits();
  return heads.length > 0 && heads.every((head) => mains.includes(head) && !ancestor(head, 'HEAD'));
}

export const split = (s) => s.split('\0').filter(Boolean);
export const codeArgs = ['--', '.', ':(exclude).features/**'];
export function tree() {
  ensure(
    !git('diff', '--name-only', '-z', ...codeArgs) &&
      !git('ls-files', '--others', '--exclude-standard', '-z', ...codeArgs),
    'Stage every intended change (including new files). Resolve unrelated changes first.',
  );
  ensure(!git('ls-files', '-u'), 'Resolve merge conflicts.');
  return digest(git('ls-files', '--stage', '-z', ...codeArgs));
}
