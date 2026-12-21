import { operationCard } from '../context/operation.mjs';
import { brief } from '../factory/brief.ts';
import { report } from '../flow/report.ts';
import { impact } from '../graph/trace.ts';
import { writeFileSync } from 'node:fs';
import { ensure } from './protocol.mjs';
import { configOf, state } from './workflow.mjs';

const word = (s) => typeof s === 'string' && /^[a-zA-Z][a-zA-Z0-9_]{0,62}$/.test(s);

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
  const flow = report(method, route);
  const output = contextText(flow, owner, operation, symbol, dependency);
  writeFileSync(folder + '/CONTEXT.md', output, { flag: 'wx' });
  process.stdout.write(
    'Context captured for specification and subsequent reviews. Inspect before sharing.\n',
  );
}

export function contextText(flow, owner, operation, symbol, dependency) {
  const card = operationCard(flow);
  ensure(
    card.owner === owner && card.operation === operation,
    'Use the actual entry port ' +
      card.owner +
      ' ' +
      card.operation +
      ' for ' +
      flow.method +
      ' ' +
      flow.path +
      '.',
  );
  const fallback = ['stale', 'missing'].includes(flow.graph.state);
  const lines = [
    '# Existing behavior before implementation',
    card.text,
    brief(owner, operation, dependency),
    fallback
      ? 'Graphify ' +
        flow.graph.state +
        '. TypeScript trace only. Search ' +
        symbol +
        ' in packages/' +
        owner +
        '/src and inspect its callers before editing.'
      : impact(owner, symbol),
  ];
  const output = lines.join('\n\n') + '\n';
  ensure(Buffer.byteLength(output) <= 60_000, 'Narrow the context.');
  return output;
}
