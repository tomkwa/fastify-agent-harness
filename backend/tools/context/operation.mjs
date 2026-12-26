import { lstatSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { modulePolicies } from '../factory/brief.ts';
import { root } from '../graph/snapshot.ts';

const tests = 'tools/db/http.test.mjs';
function requireMap(ok, reason) {
  if (!ok) {
    throw new Error('[MAP] ' + reason);
  }
}

function read(path) {
  const full = join(root, path);
  const info = lstatSync(full, { throwIfNoEntry: false });
  requireMap(
    info?.isFile() && realpathSync(full) === full && info.size <= 1024 * 1024,
    'Check ' + path + '.',
  );
  return readFileSync(full, 'utf8');
}

// IDs link approved examples to literal Node test titles, not to line numbers or test bodies.
export function testSites(content) {
  const source = ts.createSourceFile(tests, content, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const hits = new Map();
  function visit(node) {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === 't' &&
      node.expression.name.text === 'test' &&
      node.arguments.length === 2 &&
      ts.isStringLiteral(node.arguments[0]) &&
      (ts.isArrowFunction(node.arguments[1]) || ts.isFunctionExpression(node.arguments[1]))
    ) {
      const title = node.arguments[0].text;
      const key = /^([A-Z][A-Z0-9]{1,11}-\d{2,4}) [^\r\n]+$/u.exec(title)?.[1];
      if (key) {
        requireMap(!hits.has(key), 'Duplicate test ID ' + key + ' in ' + tests + '.');
        // Node reports the position of the property name in t.test(), one-based.
        const position = source.getLineAndCharacterOfPosition(node.expression.name.getStart(source));
        hits.set(key, { title, line: position.line + 1, column: position.character + 1 });
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return hits;
}

function scenarioIds(map) {
  return [...map.matchAll(/^\|[ \t]*([A-Z][A-Z0-9]{1,11}-\d{2,4})[ \t]*\|[ \t]*[^|\s]/gmu)].map((m) => m[1]);
}

// Every ID in every card, also of a route that pnpm flow cannot follow. pnpm check:cards ties cards to routes.
export function allScenarioIds() {
  return readdirSync(join(root, 'docs/features')).flatMap((file) => scenarioIds(read('docs/features/' + file)));
}

// Static titles only prove a test exists. A full run must also pass each card ID exactly once.
export function unprovenScenarios(ids, cases, sites = testSites(read(tests))) {
  return ids.filter((id) => {
    const site = sites.get(id);
    const matches = cases.filter((c) => c.file === tests && c.name.startsWith(id + ' '));
    if (!site || matches.length !== 1) {
      return true;
    }
    const [leaf] = matches;
    return leaf.failed || leaf.skipped || leaf.name !== site.title ||
      leaf.line !== site.line || leaf.column !== site.column;
  });
}

function resolvePort(step, modules) {
  const owner = step.contract?.match(/^packages\/([a-z][a-z0-9_]*)\/src\/contracts\//u)?.[1];
  const match = /^([A-Z]\w*)\.([a-z]\w*)$/u.exec(step.label);
  requireMap(
    owner && match && Object.hasOwn(modules, owner) && modules[owner].exports.includes(match[1]),
    'Check the registered public contract for ' + step.label + '.',
  );
  return { owner, method: match[2] };
}

function sources() {
  return {
    modules: modulePolicies(),
    routes: JSON.parse(read('tools/routes/public.json')),
    sites: testSites(read(tests)),
    read,
  };
}

export function operationCard(flow, data = sources()) {
  const endpoint = flow.method + ' ' + flow.path;
  requireMap(
    flow.problems.length === 0,
    'Partial flow for ' + endpoint + '. Inspect pnpm flow ' + endpoint + '.',
  );
  requireMap(flow.graph?.state !== 'invalid', 'Invalid Graphify snapshot. Inspect pnpm graph:status.');
  const ports = new Map(
    flow.steps.filter((step) => step.kind === 'port').map((step) => [step, resolvePort(step, data.modules)]),
  );
  const entry = ports.values().next().value;
  requireMap(entry, 'Expected one public entry port for ' + endpoint + '.');
  const { owner, method } = entry;
  const operationId = owner + '.' + method;
  const policy = data.routes[operationId];
  requireMap(
    policy &&
      endpoint === policy.method + ' ' + policy.path &&
      ['pure', 'read', 'write'].includes(policy.access),
    'Check ' + operationId + ' in tools/routes/public.json.',
  );
  const path = 'docs/features/' + operationId + '.md';
  const map = data.read(path).trim();
  requireMap(map.includes('`' + endpoint + '`'), 'Document ' + endpoint + ' in ' + path + '.');
  const ids = scenarioIds(map);
  requireMap(
    ids.length && new Set(ids).size === ids.length,
    'Expected distinct scenario IDs in ' + path + '.',
  );
  const lines = [
    map,
    '',
    '## Punkty zmiany',
    '',
    'Możliwe ścieżki z TypeScript. Potwierdź wykonanie przez pnpm test:http.',
    '',
    '- ' + endpoint + ' | ' + flow.steps[0].at + ' | ' + path,
    '- ' + operationId + ' | dostęp operacji według tools/routes/public.json — ' + policy.access,
  ];
  for (const step of flow.steps) {
    const port = ports.get(step);
    if (port) {
      const { schema, dependsOn } = data.modules[port.owner];
      const wiring = step.wiring ? ' | ' + step.factory + ' @ ' + step.wiring : '';
      lines.push(
        '- ' +
          step.label +
          ' | ' +
          step.contract +
          wiring +
          ' | schemat ' +
          schema +
          ' | dozwolone zależności modułu ' +
          (dependsOn.join(', ') || 'brak'),
      );
    } else if (step.kind === 'call' || step.kind === 'sql') {
      lines.push('- ' + step.label + ' | ' + (step.target ?? step.at));
    }
  }
  lines.push('', 'Lokalizacje testów. Wynik wymaga osobnego uruchomienia.', '');
  for (const id of ids) {
    requireMap(data.sites.has(id), 'Missing literal t.test title starting with ' + id + ' in ' + tests + '.');
    const { line, title } = data.sites.get(id);
    lines.push('- ' + tests + ':' + line + ' | ' + title);
  }
  if (flow.graph) {
    lines.push(
      '',
      'Graphify ' +
        flow.graph.state +
        ' | potwierdzone miejsca wywołań AST ' +
        flow.graph.nativeCalls.length +
        '.',
    );
  }
  return { owner, operation: method, ids, path, text: lines.join('\n') };
}

function coverage(flows, data) {
  const covered = new Map();
  requireMap(flows.length, 'No routes. Inspect pnpm flow.');
  for (const flow of flows) {
    const card = operationCard(flow, data);
    for (const id of card.ids) {
      requireMap(
        !covered.has(id) || covered.get(id) === card.path,
        'Scenario ID reused across maps: ' + id + '.',
      );
      covered.set(id, card.path);
    }
  }
  return covered;
}

export function checkCards(flows, data = sources()) {
  const covered = coverage(flows, data);
  // List every one: during CASES the Proof IDs are expected here, another ID is not.
  const missing = [...data.sites.keys()].filter((id) => !covered.has(id));
  requireMap(!missing.length, 'Missing map for test ID ' + missing.join(', ') + '.');
  return covered.size;
}

// Literal titles of HTTP tests whose scenario ID has no card row yet. Every other card error throws.
export function unmappedTitles(flows, data = sources()) {
  const covered = coverage(flows, data);
  return data.sites.entries().filter(([id]) => !covered.has(id)).map(([, site]) => site.title).toArray();
}
