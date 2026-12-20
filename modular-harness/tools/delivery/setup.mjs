// Runs before the first install. The manifest checks the contents of a trusted starter ZIP.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { hash } from 'node:crypto';
import { lstatSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { devNull } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const manifest = '.starter.json';
const root = resolve(import.meta.dirname, '../..');
const stat = (path) => lstatSync(path, { throwIfNoEntry: false });
// Do not inherit a Git hook's working tree, index, author, or global configuration.
const options = {
  env: { PATH: process.env.PATH, GIT_CONFIG_GLOBAL: devNull, GIT_CONFIG_NOSYSTEM: '1' },
  encoding: 'utf8',
  stdio: 'pipe',
};
const git = (...args) => execFileSync('git', args, options);

function read(path) {
  const info = stat(path);
  assert(
    info?.isFile() && info.nlink === 1 && realpathSync(path) === resolve(path),
    'Missing or linked starter file.',
  );
  return readFileSync(path);
}

function inventory(files) {
  assert(
    Array.isArray(files) && files.includes('tools/delivery/setup.mjs') && files.includes('package.json'),
    'Invalid starter manifest.',
  );
  const excluded = /^(?:\.|\.\.|\.git|\.env(?:\..*)?|\.npmrc|\.ssh|.*\.(?:pem|key))$/i;
  const entries = files.map((path) => {
    assert(
      typeof path === 'string' &&
        path !== manifest &&
        /^[a-z0-9._/ -]+$/i.test(path) &&
        path.split('/').every((part) => part && !excluded.test(part)),
      'Unsafe starter manifest path.',
    );
    return [path, hash('sha256', read(path))];
  });
  const sha256 = hash('sha256', JSON.stringify(entries));
  return JSON.stringify({ files, sha256 }, null, 2) + '\n';
}

function packageStarter() {
  assert(
    stat('.git')?.isDirectory() && !git('status', '--porcelain', '-uno'),
    'Package from a clean Git checkout.',
  );
  const files = git('ls-files', '-z')
    .split('\0')
    .filter((path) => path && path !== manifest);
  const temp = manifest + '.' + process.pid + '.tmp';
  writeFileSync(temp, inventory(files), { flag: 'wx' });
  renameSync(temp, manifest);
}

function checkLocation() {
  for (let dir = root; ; dir = dirname(dir)) {
    assert(dir === root || !stat(join(dir, '.git')), 'A parent directory is already a Git repository.');
    assert(
      !stat(join(dir, 'HEAD')) || !stat(join(dir, 'objects')),
      'Cannot initialize inside a bare repository.',
    );
    if (dir === dirname(dir)) {
      return;
    }
  }
}

function setup() {
  const local = stat('.git');
  if (local) {
    if (spawnSync('git', ['rev-parse', '--verify', '--quiet', 'HEAD'], options).status === 0) {
      process.stdout.write('Existing Git history. Setup skipped.\n');
      return;
    }
    assert(
      local.isDirectory() &&
        git('rev-parse', '--git-common-dir').trim() === '.git' &&
        realpathSync(git('rev-parse', '--show-toplevel').trim()) === root,
      'Expected a local Git directory.',
    );
    assert(git('branch', '--show-current').trim() === 'main', 'Expected unborn main.');
    assert(!git('for-each-ref'), 'Existing Git history. Cannot initialize main.');
    assert(!git('ls-files', '-z'), 'Existing staged files. Setup stopped.');
  }
  checkLocation();
  const original = read(manifest).toString('utf8');
  const { files } = JSON.parse(original);
  assert(inventory(files) === original, 'Starter files differ from the manifest. Preserve local changes.');
  if (!local) {
    git('init', '-q', '-b', 'main');
  }
  const paths = ['--', manifest, ...files];
  git('--literal-pathspecs', 'add', ...paths);
  git(
    '--literal-pathspecs',
    '-c',
    'user.name=Factory starter',
    '-c',
    'user.email=starter@example.invalid',
    'commit',
    '-qm',
    'Initialize modular harness',
    '--only',
    ...paths,
  );
  process.stdout.write('Created a local starter commit on main.\n');
}

try {
  assert(realpathSync('.') === root, 'Run setup from the starter root.');
  if (process.argv.length === 3 && process.argv[2] === '--manifest') {
    packageStarter();
  } else {
    assert(process.argv.length === 2, 'Unexpected setup arguments.');
    setup();
  }
} catch (error) {
  process.stderr.write('[SETUP] ' + error.message + '\n');
  process.exitCode = 1;
}
