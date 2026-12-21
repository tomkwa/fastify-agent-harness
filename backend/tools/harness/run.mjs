// Node --run executes package scripts with the local binaries on PATH, without repeated installs.
import { spawn } from 'node:child_process';

function run(name) {
  return new Promise((resolve, reject) => {
    const start = performance.now();
    const child = spawn(process.execPath, ['--run', name], {
      env: { ...process.env, NO_COLOR: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let log = '';
    for (const stream of [child.stdout, child.stderr]) {
      stream.on('data', (chunk) => {
        log += chunk;
      });
    }
    child.on('error', reject);
    child.on('close', (code) => {
      const ms = Math.round(performance.now() - start);
      if (code !== 0) {
        process.stderr.write('FAIL pnpm ' + name + ' (' + ms + ' ms)\n' + log.trim() + '\n');
      } else {
        process.stdout.write('PASS pnpm ' + name + ' (' + ms + ' ms)\n');
      }
      resolve(code === 0);
    });
  });
}

// Declarations must exist before type-aware rules read workspace exports.
for (const stage of [
  ['check:policy', 'check:graph', 'check:skills'],
  ['check:types'],
  ['check:flow', 'check:routes', 'check:cards', 'check:lint', 'check:dead', 'check:duplicates', 'test'],
]) {
  const results = await Promise.all(stage.map(run));
  if (results.includes(false)) {
    process.stderr.write(
      'Fix the first failing check and rerun pnpm check. Keep tests and guardrails intact.\n',
    );
    process.exitCode = 1;
    break;
  }
}
