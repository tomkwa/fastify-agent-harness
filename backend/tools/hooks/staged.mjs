import { spawnSync } from 'node:child_process';
import { git, linter, root, sources } from './files.mjs';

const paths = git('diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z', '--').split('\0');
const files = sources(paths);
if (files.length > 0) {
  const result = spawnSync(linter, ['--deny-warnings', '--', ...files], { cwd: root, stdio: 'inherit' });
  if (result.error) {
    process.stderr.write(
      'Install workspace dependencies with pnpm install --frozen-lockfile. ' + result.error.message + '\n',
    );
  }
  process.exitCode = result.status ?? 1;
}

// A factory branch commits one complete reviewed unit. Other work is unaffected locally.
const branch = git('branch', '--show-current').trim();
if (branch.startsWith('feature/')) {
  const { complete } = await import('../delivery/workflow.mjs');
  complete(branch.slice('feature/'.length));
}
