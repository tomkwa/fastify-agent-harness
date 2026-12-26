import { channel } from 'node:diagnostics_channel';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import ts from 'typescript';
import { readModules } from '../architecture/modules.ts';

function requireRule(value, fix) {
  if (!value) {
    throw new Error('[ROUTE-002] ' + fix);
  }
}

// Install before any plugin. Treat HEAD just like other routes (automatic HEAD is off).
export async function observed(buildApi) {
  const keys = [];
  const init = channel('fastify.initialization');
  const attach = ({ fastify }) => {
    fastify.addHook('onRoute', ({ method, url, constraints }) => {
      requireRule(!constraints || !Object.keys(constraints).length,
        'Add host/version constraints to the route identity before using them.');
      for (const verb of [method].flat()) {
        keys.push(verb + ' ' + url);
      }
    });
  };
  init.subscribe(attach);
  let api;
  try {
    // One unreachable URL per registered module. The app only reports that it cannot look for unfinished effects.
    api = buildApi(Object.fromEntries(readModules().map(({ name }) => [name, 'postgresql://127.0.0.1:1/' + name])));
  } finally {
    init.unsubscribe(attach);
  }
  try {
    await api.ready();
    return keys.sort((a, b) => a < b ? -1 : Number(a > b));
  } finally {
    await api.close();
  }
}

export function verifyProjection(source, operation, label) {
  const members = [];
  const visit = (n) => {
    if (ts.isPropertyAssignment(n) && n.name.getText() === operation) {
      members.push(n.initializer);
    }
    ts.forEachChild(n, visit);
  };
  visit(ts.createSourceFile('factory.ts', source, ts.ScriptTarget.Latest, true));
  const fn = members[0];
  const param = fn?.parameters?.[0]?.name;
  const call = fn?.body;
  requireRule(members.length === 1 && ts.isArrowFunction(fn) && fn.parameters.length === 1
    && ts.isIdentifier(param) && !fn.parameters[0].initializer
    && ts.isCallExpression(call) && ts.isIdentifier(call.expression) && call.arguments.length === 1
    && ts.isIdentifier(call.arguments[0]) && param.text === call.arguments[0].text,
    label + ' is pure. Its factory must forward only the input, e.g. (input) => compute(input).');
}

// Compare multisets. A renamed public address can pass runtime parity while breaking clients.
export function compare(routes, policy, flows, actual, read = (file) => readFileSync(file, 'utf8')) {
  const keys = routes.map((r) => r.key).sort();
  const statics = flows.map((f) => f.method + ' ' + f.path).sort();
  requireRule(isDeepStrictEqual(keys, actual), 'Fastify registered ' + JSON.stringify(actual) +
    ' but the route files declare ' + JSON.stringify(keys) + '. Remove extra plugins or restore a missing mount.');
  requireRule(isDeepStrictEqual(keys, statics), 'Compiler API sees ' + JSON.stringify(statics) +
    ' instead of ' + JSON.stringify(keys) + '. Restore direct generated registration.');
  requireRule(isDeepStrictEqual(Object.keys(policy).sort(), routes.map((r) => r.id).sort()),
    'Reconcile route IDs with the reviewed contract in tools/routes/public.json.');
  for (const { id, key, contract, operation, owner } of routes) {
    const rule = policy[id];
    const flow = flows.find((f) => f.method + ' ' + f.path === key);
    const ports = flow.steps.filter((s) => s.kind === 'port').map((s) => s.label);
    const sql = flow.steps.filter((s) => s.kind === 'sql').map((s) => s.label);
    const writes = sql.filter((s) => !s.startsWith('SELECT '));
    requireRule(!flow.problems.length && key === rule.method + ' ' + rule.path &&
      ports[0] === contract + '.' + operation && isDeepStrictEqual(ports, rule.ports)
      && isDeepStrictEqual(writes, rule.writes), id + ' differs from the approved path, ports or writes. Inspect pnpm flow ' + key + '.');
    requireRule(['pure', 'read', 'write'].includes(rule.access) &&
      (rule.access === 'write' || !writes.length), id + ' violates its declared access.');
    if (rule.access === 'write') {
      const { bodies, document } = rule.example ?? {};
      const changes = rule.method !== 'POST' || rule.path.includes(':');
      const complete = rule.method === 'DELETE' ? !bodies : bodies?.length === 2 && !isDeepStrictEqual(...bodies);
      requireRule(rule.method !== 'GET' && complete && changes === (typeof document === 'string'),
        id + ' saves, so the common accidents have to run on it. Give it in tools/routes/public.json an example with two different' +
        ' valid bodies, none for DELETE,' + (changes ? ' and with document: the SQL that inserts one sample, with $new as its id.' : ' and without document.'));
    }
    if (rule.access === 'pure') {
      const first = flow.steps.find((s) => s.kind === 'port');
      const calls = flow.steps.filter((s) => s.kind === 'call');
      const file = 'packages/' + owner + '/src/';
      requireRule(!sql.length && ports.length === 1 && first?.target?.startsWith(file + 'infrastructure/')
        && calls.some((s) => s.target?.startsWith(file + 'operations/' + operation + '/execute.ts:'))
        && !flow.steps.some((s) => s.kind === 'callback'), id + ' cannot use SQL, other services or callbacks.');
      verifyProjection(read(first.target.split(':')[0]), operation, id);
    }
  }
}
