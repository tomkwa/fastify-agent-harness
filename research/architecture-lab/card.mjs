// Read-only demonstration. The runtime route inventory is a separate experiment.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { report } from '../../tools/flow/report.ts';
import { root } from '../../tools/graph/snapshot.ts';

const examples = {
  'ORD-01': 'rejects different inputs even when they round to the same total',
  'ORD-02': 'discount retries require the original inputs after a failed invoice',
  'ORD-03': 'rejects inconsistent billing data on retry',
};

const read = (file) => readFileSync(join(root, file), 'utf8');

function testSites(path) {
  const source = ts.createSourceFile(path, read(path), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const hits = new Map();
  function visit(node) {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === 'test' &&
      node.arguments.length &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      const title = node.arguments[0].text;
      const at = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
      hits.set(title, [...(hits.get(title) ?? []), at]);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return hits;
}

function card(method, path) {
  const flow = report(method, path);
  assert.deepEqual(flow.problems, [], 'Partial flow. Inspect the handler and the injected ports.');
  const ports = flow.steps.filter((step) => step.kind === 'port');
  const operation = ports[0]?.label;
  assert.equal(operation, 'Orders.place', 'This pilot covers Orders.place only.');
  const map = read('docs/features/orders.place.md');
  assert.ok(
    map.includes('`' + method + ' ' + path + '`'),
    'Check the feature map against the current endpoint.',
  );
  const { modules } = JSON.parse(read('tools/architecture/modules.json'));
  const lines = [
    map.trim(),
    '',
    '## Bieżące odniesienia z kodu',
    '',
    'Możliwe ścieżki, bez potwierdzenia wykonania.',
  ];
  for (const port of ports) {
    const owner = port.contract?.match(/^packages\/([a-z][a-z0-9_]*)\/src\/contracts\//u)?.[1];
    assert.ok(owner && Object.hasOwn(modules, owner), 'Unresolved contract owner.');
    const { schema, dependsOn } = modules[owner];
    lines.push(
      '- ' +
        port.label +
        ' | ' +
        port.contract +
        ' | schemat ' +
        schema +
        ' | dozwolone zależności modułowe ' +
        (dependsOn.join(', ') || 'brak'),
    );
  }
  for (const step of flow.steps.filter((s) => s.kind === 'call' || s.kind === 'sql')) {
    lines.push('- ' + step.label + ' | ' + (step.target ?? step.at));
  }
  const tests = 'tools/db/http.test.mjs';
  const sites = testSites(tests);
  const keys = [...map.matchAll(/^\| (ORD-\d+) \|/gmu)].map((m) => m[1]);
  assert.deepEqual(keys, Object.keys(examples), 'Map and test anchors differ.');
  lines.push('', 'Odniesienia do testów. Uruchom je, aby potwierdzić zachowanie.');
  for (const [id, title] of Object.entries(examples)) {
    const loc = sites.get(title);
    assert.equal(loc?.length, 1, 'Expected one test named ' + title);
    lines.push('- ' + id + ' | ' + tests + ':' + loc[0] + ' | ' + title);
  }
  lines.push(
    '',
    'Graphify ' +
      flow.graph.state +
      ' | bezpośrednio potwierdzone miejsca wywołań AST ' +
      flow.graph.nativeCalls.length +
      '.',
  );
  return lines.join('\n');
}

try {
  assert.equal(process.argv.length, 4, 'node docs/architecture-lab/card.mjs POST /orders');
  process.stdout.write(card(process.argv[2], process.argv[3]) + '\n');
} catch (error) {
  process.stderr.write('[MAP] ' + error.message + '\n');
  process.exitCode = 1;
}
