import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

// The policy CLI comes from this checkout, the candidate is a separate repository, as in the CI job.
const cli = fileURLToPath(new URL('./cli.mjs', import.meta.url));
const tracked = [
  'README.md',
  'docs/hooki.md',
  'docs/old.md',
  'docs/features/orders.place.md',
  'docs/agents/operations.md',
  'docs/addy/README.md',
  'docs/data.json',
  'AGENTS.md',
  'CLAUDE.md',
  'ARCHITECTURE.md',
  '.agents/skills/factory/SKILL.md',
  '.claude/settings.json',
  '.claude/agents/sol-reviewer.md',
  '.claude/agents/sol-arbiter.md',
  '.codex/hooks.json',
  '.cursor/hooks.json',
  '.cursor/rules/project.mdc',
  '.github/workflows/quality.yml',
  'tools/delivery/gates.mjs',
  'tools/README.md',
  'db/00-roles.sql',
  'package.json',
  'pnpm-lock.yaml',
  'tsconfig.json',
  'lefthook.yml',
  'apps/api/src/app.ts',
  'packages/orders/src/index.ts',
  'packages/orders/tests/order.test.ts',
  'packages/orders/README.md',
];

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'factory ci '));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const options = {
    cwd,
    env: { PATH: process.env.PATH, HOME: cwd, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' },
    encoding: 'utf8',
    stdio: 'pipe',
    timeout: 10_000,
  };
  const git = (...args) => execFileSync('git', args, options).trim();
  const write = (file, text = 'changed\n') => {
    mkdirSync(join(cwd, dirname(file)), { recursive: true });
    writeFileSync(join(cwd, file), text);
  };
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Factory test');
  git('config', 'user.email', 'test@example.invalid');
  for (const file of tracked) {
    write(file, 'baseline ' + file + '\n');
  }
  git('add', '.');
  git('commit', '-qm', 'Baseline');
  const base = git('rev-parse', 'main');
  // Commit one pull request on a new branch from main and run the exact CI command against it.
  function pr(branch, change, env = { FACTORY_HEAD_REF: branch }, against = base) {
    git('switch', '-q', '-c', branch, 'main');
    change();
    git('add', '-A');
    git('commit', '-q', '--allow-empty', '-m', 'Change');
    try {
      return execFileSync(process.execPath, [cli, 'ci', branch.replace(/^feature\//, ''), against], {
        ...options,
        env: { ...options.env, ...env },
      });
    } finally {
      git('switch', '-q', 'main');
    }
  }
  return { git, write, pr, base, cwd };
}

void test('a documentation-only pull request passes the factory job without a feature and says why', (t) => {
  const { git, write, pr } = fixture(t);
  const result = JSON.parse(
    pr('docs/typo', () => {
      write('README.md');
      write('docs/hooki.md');
      write('docs/new-page.md');
      git('rm', '-q', 'docs/old.md');
    }),
  );
  assert.equal(result.accepted, true);
  assert.match(result.reason, /Documentation only.*docs\/agents\/verification\.md/);
  assert.deepEqual(result.files, ['README.md', 'docs/hooki.md', 'docs/new-page.md', 'docs/old.md']);
  const renamed = JSON.parse(pr('docs/rename', () => git('mv', 'docs/hooki.md', 'docs/hooks.md')));
  assert.deepEqual(renamed.files, ['docs/hooki.md', 'docs/hooks.md']);
});

void test('every other path, mixed change, move, deletion, link or lookalike still requires a feature', (t) => {
  const { git, write, pr, cwd } = fixture(t);
  const rejected = (branch, change, path) =>
    assert.throws(
      () => pr(branch, change),
      (error) =>
        error.stderr.includes('Expected exact base and feature/<id> branch.') &&
        error.stderr.includes(JSON.stringify(path)),
      branch,
    );
  let n = 0;
  const exempt = new Set(['README.md', 'docs/hooki.md', 'docs/old.md']);
  for (const path of tracked.filter((p) => !exempt.has(p))) {
    rejected('docs/edit-' + n++, () => write(path), path);
  }
  for (const path of ['docs/x.md/index.ts', 'README.md.ts', 'docs/notes.txt', 'docs/guide.MD', '.features/x/IDEA.md']) {
    rejected('docs/lookalike-' + n++, () => write(path), path);
  }
  rejected('docs/mixed', () => { write('README.md'); write('apps/api/src/app.ts'); }, 'apps/api/src/app.ts');
  rejected('docs/move', () => git('mv', 'apps/api/src/app.ts', 'docs/app.md'), 'apps/api/src/app.ts');
  rejected('docs/delete', () => git('rm', '-q', 'packages/orders/tests/order.test.ts'),
    'packages/orders/tests/order.test.ts');
  rejected('docs/link', () => symlinkSync('../apps/api/src/app.ts', join(cwd, 'docs/app.md')), 'docs/app.md');
  rejected('docs/typechange', () => {
    rmSync(join(cwd, 'docs/hooki.md'));
    symlinkSync('../AGENTS.md', join(cwd, 'docs/hooki.md'));
  }, 'docs/hooki.md');
  rejected('docs/executable', () => chmodSync(join(cwd, 'docs/hooki.md'), 0o755), 'docs/hooki.md');
  // A candidate cannot widen the allowlist: the policy CLI from the base runs, never the candidate's copy.
  rejected('docs/policy', () => {
    write('tools/delivery/gates.mjs', 'export const isProseDoc = () => true;\n');
    write('README.md');
  }, 'tools/delivery/gates.mjs');
});

void test('feature branches and malformed CI input behave as before', (t) => {
  const { write, pr, base } = fixture(t);
  assert.throws(() => pr('feature/typo', () => write('README.md')), /Missing file or Git metadata/);
  assert.throws(() => pr('feature/Bad', () => write('README.md')), /Expected exact base/);
  assert.throws(() => pr('docs/empty', () => {}), /No documentation change found/);
  assert.throws(() => pr('docs/no-ref', () => write('README.md'), {}), /Expected exact base/);
  assert.throws(() => pr('docs/short', () => write('README.md'), undefined, base.slice(0, 12)), /Expected exact base/);
});
