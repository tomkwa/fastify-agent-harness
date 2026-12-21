import { writeFileSync, renameSync } from 'node:fs';
import { discover, render, checkGenerated } from './registry.mjs';

try {
  const routes = discover();
  if (process.argv.length === 3 && process.argv[2] === '--check') {
    checkGenerated(routes);
  } else if (process.argv.length === 2) {
    const target = 'apps/api/src/routes.generated.ts';
    const tmp = target + '.' + process.pid + '.tmp';
    writeFileSync(tmp, render(routes), { flag: 'wx' });
    renameSync(tmp, target);
  } else {
    throw new Error('Use pnpm routes:generate [--check]');
  }
  process.stdout.write('Routes: ' + routes.map((r) => r.id).join(', ') + '\n');
} catch (error) {
  process.stderr.write(error.message + '\n');
  process.exitCode = 1;
}
