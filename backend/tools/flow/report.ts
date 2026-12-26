import { currentGraph } from '../graph/snapshot.ts';
import { analyze } from './analyze.ts';
import type { Flow } from './analyze.ts';

// Cross-check Graphify's independent AST extraction. Do not count the TS overlay
// as independent confirmation. Read test paths only from the verified inventory.
function evidence(flow: Flow) {
  const graph = currentGraph();
  const tests = new Set<string>();
  const calls = new Set<string>();
  if ('data' in graph) {
    const nodes = new Map(graph.data.nodes.map((n) => [n.id, n]));
    const targets = new Set(flow.steps.map((s) => (s.target ?? s.at).split(':')[0]));
    for (const edge of graph.data.edges) {
      if (edge._origin !== 'ast' || edge.confidence !== 'EXTRACTED') {
        continue;
      }
      const from = nodes.get(edge.source);
      const to = nodes.get(edge.target);
      if (!from || !to || edge.source_file !== from.source_file || !targets.has(to.source_file)) {
        continue;
      }
      if (edge.relation === 'imports' && from.source_file.includes('/tests/')) {
        tests.add(from.source_file);
      }
      if (edge.relation === 'calls') {
        const site = from.source_file + ':' + edge.source_location?.slice(1);
        const dest = to.source_file + ':' + to.source_location?.slice(1);
        if (flow.steps.some((s) => s.kind === 'call' && s.at === site && s.target === dest)) {
          calls.add(site);
        }
      }
    }
  }
  return { state: graph.state, nativeCalls: [...calls].sort(), tests: [...tests].sort().slice(0, 8) };
}

export function report(method: string, path: string) {
  const matches = analyze().filter((f) => f.method === method && f.path === path);
  const flow = matches[0];
  if (matches.length !== 1 || !flow) {
    throw new Error(
      '[FLOW-001] Expected one matching Fastify route. Check the method, literal path and inline handler.',
    );
  }
  return { ...flow, graph: evidence(flow) };
}

export function render(flow: ReturnType<typeof report>) {
  const { graph } = flow;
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
      s.kind === 'effect' ? 'after the save is committed, then in the background until it succeeds' : '',
      s.kind === 'external' ? 'outside this code' : '',
      graph.nativeCalls.includes(s.at) ? '+ Graphify AST' : '',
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
  lines.push(
    'Graphify ' +
      graph.state +
      ' | ' +
      graph.nativeCalls.length +
      ' native calls confirmed separately from the TS overlay.',
  );
  if (graph.tests.length) {
    lines.push('Related test imports: ' + graph.tests.join(', '));
  }
  if (!['local', 'starter'].includes(graph.state)) {
    lines.push('TypeScript only. Run pnpm graph:refresh if installed.');
  }
  for (const problem of flow.problems) {
    lines.push('[FLOW-003] Partial trace. ' + problem);
  }
  lines.push(
    'Inspect source. For questions or review, report findings and stop. For product changes follow .agents/skills/factory/SKILL.md and run pnpm brief per owner. Once SPEC and PLAN have passed, high risk starts with CASES tests. Edit production code only in BUILD.',
  );
  return lines.join('\n');
}
