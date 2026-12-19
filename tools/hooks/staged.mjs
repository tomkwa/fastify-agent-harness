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
