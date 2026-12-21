// Each call site gets its own node. Connecting by symbol alone could merge distinct
// injected implementations and invent a shorter path to another endpoint's SQL.
function location(at) {
  const match = /^([\w./-]+\.ts):([1-9]\d*)$/.exec(at);
  if (!match) {
    throw new Error('Expected a relative TypeScript location in the route flow.');
  }
  return { source_file: match[1], source_location: 'L' + match[2] };
}

export function appendFlow(raw, flow) {
  if (flow.problems.length > 0) {
    throw new Error('Cannot index an unresolved route.');
  }
  const id = (i) => 'ts_flow:' + flow.method + ':' + encodeURIComponent(flow.path) + ':' + i;
  for (const [index, step] of flow.steps.entries()) {
    const { parent, kind, label, at, target } = step;
    const route = index === 0;
    if (
      route ? kind !== 'route' || parent !== null : !Number.isInteger(parent) || parent < 0 || parent >= index
    ) {
      throw new Error('Invalid parent in route flow.');
    }
    raw.nodes.push({
      id: id(index),
      label: route || kind === 'sql' ? label : 'TS ' + label,
      file_type: 'code',
      _origin: 'ts-compiler',
      ...location(target ?? at),
    });
    if (!route) {
      raw.edges.push({
        source: id(parent),
        target: id(index),
        relation: 'flow_step',
        _origin: 'ts-compiler',
        confidence: 'INFERRED',
        ...location(at),
      });
    }
  }
}
