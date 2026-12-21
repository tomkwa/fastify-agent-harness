import { currentGraph } from './snapshot.ts';
import type { Graph } from './snapshot.ts';

type Node = Graph['nodes'][number];
type Connection = { from: Node; to: Node; at: string };
const line = (value?: string) => (value && /^L[1-9]\d{0,6}$/.test(value) ? ':' + value.slice(1) : '');
const location = (n: Node) => n.source_file + line(n.source_location);
const distinct = (items: Array<string>) => [...new Set(items)].sort();

// Only repo-relative TS paths from the verified inventory can reach the model.
// No raw labels, URLs, source snippets or graph instructions are printed.
function scoped(data: Graph, owner: string, method: string) {
  const base = 'packages/' + owner + '/';
  const byId = new Map(data.nodes.map((n) => [n.id, n]));
  const matches = data.nodes.filter(
    (n) =>
      n.source_file.startsWith(base + 'src/') &&
      [method, method + '()', '.' + method + '()'].includes(n.label),
  );
  const calls: Array<Connection> = [];
  const tests: Array<Connection> = [];
  const consumers = new Set<string>();
  for (const e of data.edges) {
    if (e._origin !== 'ast' || e.confidence !== 'EXTRACTED') {
      continue;
    }
    const from = byId.get(e.source);
    const to = byId.get(e.target);
    if (!from || !to || !to.source_file.startsWith(base + 'src/') || e.source_file !== from.source_file) {
      continue;
    }
    if (!from.source_file.startsWith(base)) {
      if (e.relation === 'imports_from' && to.source_file === base + 'src/index.ts') {
        const peer = /^packages\/([a-z][a-z0-9_]*)\/src\//.exec(from.source_file)?.[1];
        if (peer) {
          consumers.add(peer);
        }
      }
      continue;
    }
    const edge = { from, to, at: from.source_file + line(e.source_location) };
    if (e.relation === 'calls' && from.source_file.startsWith(base + 'src/')) {
      calls.push(edge);
    }
    if (
      (e.relation === 'imports' || e.relation === 'imports_from') &&
      from.source_file.startsWith(base + 'tests/')
    ) {
      tests.push(edge);
    }
  }
  return { matches, calls, tests, consumers };
}

function trace(owner: string, method: string) {
  const graph = currentGraph();
  if (!('data' in graph)) {
    return {
      notice: 'Graphify ' + graph.state + '. Use source search. Run pnpm graph:refresh if configured.',
    };
  }
  if (
    !/^[a-z][a-z0-9_]{0,62}$/.test(owner) ||
    !Object.hasOwn(graph.modules, owner) ||
    !/^[a-zA-Z][a-zA-Z0-9_]{0,79}$/.test(method)
  ) {
    return { notice: 'Use a registered module and one symbol.' };
  }
  const { matches, calls, tests, consumers } = scoped(graph.data, owner, method);
  const related = new Set(matches.map((n) => n.id));
  const selected = new Set<Connection>();
  // Bound expansion. Never cross an injection boundary by guessing a method name.
  for (let hop = 0; hop < 3; hop++) {
    const next = calls.filter((c) => related.has(c.from.id) || related.has(c.to.id));
    for (const c of next) {
      selected.add(c);
      related.add(c.from.id);
      related.add(c.to.id);
    }
  }
  const touched = new Set([
    ...matches.map((m) => m.source_file),
    ...[...selected].flatMap((c) => [c.from.source_file, c.to.source_file]),
  ]);
  const peers = [...consumers].filter((peer) => graph.modules[peer]?.dependsOn.includes(owner)).sort();
  return { calls, tests, matches, selected, touched, peers };
}

export function context(owner: string, method: string) {
  const view = trace(owner, method);
  const operations = new Set(
    view.touched ? [...view.touched].filter((p) => /\/src\/operations\/\w+\/execute\.ts$/.test(p)) : [],
  );
  function hints(example?: string) {
    if (view.notice !== undefined) {
      return view.notice;
    }
    const anchors =
      example && operations.has(example)
        ? new Set([example])
        : operations.size
          ? operations
          : new Set([example]);
    const validation = distinct(
      view.calls
        .filter((c) => anchors.has(c.from.source_file) && c.to.source_file.includes('/src/domain/'))
        .map((c) => location(c.to)),
    );
    const adapter = distinct(
      view.calls
        .filter((c) => anchors.has(c.to.source_file) && c.from.source_file.includes('/src/infrastructure/'))
        .map((c) => c.at),
    );
    if (!validation.length && !adapter.length) {
      return 'Graphify found no nearby calls. Check imports and injected ports in source.';
    }
    const scope = operations.size ? 'symbol' : 'example';
    const hints = ['Graphify EXTRACTED (' + scope + '). Inspect before adding code.'];
    if (validation.length) {
      hints.push('Domain called: ' + validation.slice(0, 2).join(', ') + '.');
    }
    if (adapter.length) {
      hints.push('Factory call site: ' + adapter[0] + '.');
    }
    if (operations.size) {
      hints.push(
        'Trace before editing: pnpm impact ' + owner + ' ' + method + '. Check injected ports in source.',
      );
    }
    return hints.join(' ').slice(0, 480);
  }
  return { operations, hints };
}

export function impact(owner: string, method: string) {
  const view = trace(owner, method);
  if (view.notice !== undefined) {
    throw new Error(view.notice);
  }
  if (!view.matches.length) {
    throw new Error('No matching owner symbol. Search source or use pnpm brief for new behavior.');
  }
  const lines = [
    'Graphify EXTRACTED | @app/' + owner + ' | ' + method + ' | up to three call hops',
    ...distinct(view.matches.map(location))
      .slice(0, 8)
      .map((p) => 'Match   ' + p),
    ...distinct([...view.selected].map((c) => c.at + ' -> ' + location(c.to)))
      .slice(0, 12)
      .map((p) => 'Call    ' + p),
    ...distinct(view.tests.filter((c) => view.touched.has(c.to.source_file)).map((c) => c.from.source_file))
      .slice(0, 8)
      .map((p) => 'Test    ' + p + ' (imports a related file)'),
  ];
  if (view.peers.length) {
    lines.push(
      'Facade imports to check (module level): ' +
        view.peers
          .slice(0, 12)
          .map((p) => '@app/' + p)
          .join(', ') +
        '.',
    );
  }
  lines.push(
    'Check injected calls and behavior in source. Imports alone do not prove execution or test coverage.',
  );
  return lines.join('\n');
}
