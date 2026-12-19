import { execFileSync } from 'node:child_process';
import { realpathSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

export const root = resolve(import.meta.dirname, '../..');
export const linter = join(root, 'node_modules/.bin/oxlint');

export function git(...args) {
  return execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 5000,
    maxBuffer: 8 * 1024 * 1024,
  });
}

// Resolve links before checking containment. Never pass an unverified path to the CLI.
export function sources(paths, cwd = root) {
  const files = new Set();
  for (const candidate of paths) {
    if (typeof candidate !== 'string' || !candidate || candidate.includes('\0')) {
      continue;
    }
    try {
      const file = realpathSync(resolve(cwd, candidate));
      const name = relative(root, file).replaceAll('\\', '/');
      if (!/^(apps|packages)\/[^/]+\/(src|tests)\/.+\.[cm]?ts$/.test(name)) {
        continue;
      }
      if (name.split('/').includes('..') || !statSync(file).isFile()) {
        continue;
      }
      files.add(file);
    } catch (error) {
      // The old path in a move, or a file removed by a later edit.
      if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') {
        throw error;
      }
    }
  }
  return [...files];
}
