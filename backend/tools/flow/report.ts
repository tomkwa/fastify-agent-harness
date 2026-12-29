import { analyze } from './analyze.ts';

export function report(method: string, path: string) {
  const matches = analyze().filter((f) => f.method === method && f.path === path);
  const flow = matches[0];
  if (matches.length !== 1 || !flow) {
    throw new Error(
      '[FLOW-001] Expected one matching Fastify route. Check the method, literal path and inline handler.',
    );
  }
  return flow;
}

export function render(flow: ReturnType<typeof report>) {
  const lines = [
    'Fastify | TypeScript Compiler API | static call sites and possible SQL branches',
    'Read across modules for impact only. Keep imports on public contracts. Verify actual writes with pnpm test:http.',
  ];
  for (const [index, s] of flow.steps.entries()) {
    const details = [
      s.target ? '-> ' + s.target : '',
      s.registrations ? 'registered via ' + s.registrations.join(' -> ') : '',
      s.contract ? 'contract ' + s.contract : '',
      s.factory ? 'wired ' + s.factory + ' at ' + s.wiring : '',
      s.schemaAt ? 'schema ' + s.schemaAt : '',
    ].filter(Boolean);
    lines.push(
      '[' +
        index +
        (s.parent === null ? '' : ' from ' + s.parent) +
        '] ' +
        s.label +
        ' at ' +
        s.at +
        (details.length ? ' ' + details.join(' | ') : ''),
    );
  }
  for (const problem of flow.problems) {
    lines.push('[FLOW-003] Partial trace. ' + problem);
  }
  return lines.join('\n');
}
