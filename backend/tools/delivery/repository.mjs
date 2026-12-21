import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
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
export function configOf(id) {
  ensure(validName(id), 'Invalid ID. Use a short lowercase slug like order-discounts.');
  const folder = '.features/' + id;
  const config = readJSON(folder + '/config.json');
  ensure(
    (keys(config, 'id base risk') ||
      (keys(config, 'id base risk evidence') && ['proof', 'legacy'].includes(config.evidence))) &&
      config.id === id &&
      typeof config.base === 'string' &&
      /^[a-f0-9]{40,64}$/.test(config.base) &&
      ['standard', 'high'].includes(config.risk),
    'Invalid config.',
  );
  git('merge-base', '--is-ancestor', config.base, 'HEAD');
  ensure(!git('ls-tree', config.base, '--', folder), 'Use a fresh ID for this feature.');
  return { folder, config };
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
