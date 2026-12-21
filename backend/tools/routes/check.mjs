import { readFileSync } from 'node:fs';
import { analyze } from '../flow/analyze.ts';
import { discover, checkGenerated } from './registry.mjs';
import { observed, compare } from './verify.mjs';

try {
  const routes = discover();
  checkGenerated(routes);
  const policy = JSON.parse(readFileSync('tools/routes/public.json', 'utf8'));
  const { buildApi } = await import('../../apps/api/dist/app.js');
  const actual = await observed(buildApi);
  compare(routes, policy, analyze(), actual);
  process.stdout.write('PASS public contract, generated imports, TS and Fastify: ' + actual.join(', ') + '\n');
} catch (error) {
  process.stderr.write(error.message + '\n');
  process.exitCode = 1;
}
