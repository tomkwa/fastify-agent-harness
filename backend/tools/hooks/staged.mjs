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
  const id = branch.slice('feature/'.length);
  process.chdir(root);
  try {
    const { complete, mergingMain } = await import('../delivery/workflow.mjs');
    // Like git rebase main, the merge only brings main in. The next feature commit and CI check the whole unit.
    if (mergingMain()) {
      process.stderr.write('[FACTORY] Committing the merge of main. Next factory step: pnpm factory rebase ' + id + '.\n');
    } else {
      complete(id);
    }
  } catch (error) {
    process.stderr.write(
      (error.code === 'ENOENT' ? 'Missing file or Git metadata. See docs/agents/verification.md.' : error.message) + '\n',
    );
    process.exitCode = 1;
  }
}
