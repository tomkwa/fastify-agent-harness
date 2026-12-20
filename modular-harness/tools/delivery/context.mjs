import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { ensure } from './protocol.mjs';
import { configOf, state } from './workflow.mjs';

const word = (s) => typeof s === 'string' && /^[a-zA-Z][a-zA-Z0-9_]{0,62}$/.test(s);

const report = (name, params) =>
  execFileSync(process.execPath, ['tools/' + name, ...params], {
    encoding: 'utf8',
    timeout: 30_000,
    maxBuffer: 64_000,
  }).trim();

export function recordContext(id, args) {
  const { folder } = configOf(id);
  const [method, route, owner, operation, symbol, dependency] = args;
  ensure(
    [5, 6].includes(args.length) &&
      ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'].includes(method) &&
      /^\/[a-zA-Z0-9_:/.-]{0,150}$/.test(route) &&
      args.slice(2).every(word),
    'context <id> POST /orders orders place placeOrder billing',
  );
  ensure(
    ['idea', 'refine', 'spec'].includes(state(id).stage),
    'Capture context before approving the specification.',
  );
  const lines = [
    '# Existing behavior before implementation',
    report('flow/cli.mjs', [method, route]),
    report('factory/cli.mjs', [owner, operation, ...(dependency ? [dependency] : [])]),
    report('graph/impact.mjs', [owner, symbol]),
  ];
  const output = lines.join('\n\n') + '\n';
  ensure(Buffer.byteLength(output) <= 60_000, 'Narrow the context.');
  writeFileSync(folder + '/CONTEXT.md', output, { flag: 'wx' });
  process.stdout.write(
    'Context captured for specification and subsequent reviews. Inspect before sharing.\n',
  );
}
