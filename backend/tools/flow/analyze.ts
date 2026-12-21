// Source-only analysis of the starter's explicit Fastify and Kysely conventions.
// Function bindings follow symbol identity at each call site, never just a method name.
import { join, relative } from 'node:path';
import ts from 'typescript';
import { root } from '../graph/snapshot.ts';

type Step = {
  kind: 'route' | 'port' | 'call' | 'callback' | 'sql';
  label: string;
  at: string;
  target?: string;
  parent: number | null;
  contract?: string;
  factory?: string;
  wiring?: string;
  registrations?: Array<string>;
  schemaAt?: string;
};
export type Flow = { method: string; path: string; steps: Array<Step>; problems: Array<string> };
type Bindings = Map<ts.Symbol, ts.Expression>;
const file = (node: ts.Node) => relative(root, node.getSourceFile().fileName).replaceAll('\\', '/');
function at(node: ts.Node) {
  const src = node.getSourceFile();
  return file(node) + ':' + (src.getLineAndCharacterOfPosition(node.getStart(src)).line + 1);
}
const isOurs = (node: ts.Node) =>
  /^(apps\/api|packages\/[a-z][a-z0-9_]*)\/src\/[\w./-]+\.ts$/.test(file(node));
const literal = (arg?: ts.Expression) => (arg && ts.isStringLiteralLike(arg) ? arg.text : undefined);
const methodName = (call: ts.CallExpression) =>
  ts.isPropertyAccessExpression(call.expression) ? call.expression.name.text : '';
const sig = (checker: ts.TypeChecker, call: ts.CallExpression) =>
  checker.getResolvedSignature(call)?.getDeclaration();

function bind(checker: ts.TypeChecker, env: Bindings, fn: ts.SignatureDeclaration, call: ts.CallExpression) {
  const scope = new Map(env);
  for (const [index, p] of fn.parameters.entries()) {
    const symbol = checker.getSymbolAtLocation(p.name);
    const value = call.arguments[index];
    if (symbol && value) {
      scope.set(symbol, value);
    }
  }
  return scope;
}

// Resolve a const or argument back through the active lexical closures.
function value(checker: ts.TypeChecker, env: Bindings, expr: ts.Expression) {
  const seen = new Set<ts.Node>();
  let node = expr;
  while (ts.isIdentifier(node) && !seen.has(node)) {
    seen.add(node);
    const symbol = checker.getSymbolAtLocation(node);
    if (!symbol) {
      break;
    }
    const decl = symbol.valueDeclaration;
    const next =
      env.get(symbol) ??
      (decl &&
      ts.isVariableDeclaration(decl) &&
      ts.isVariableDeclarationList(decl.parent) &&
      (decl.parent.flags & ts.NodeFlags.Const) !== 0
        ? decl.initializer
        : undefined);
    if (!next) {
      break;
    }
    node = next;
  }
  return node;
}

function implementation(
  checker: ts.TypeChecker,
  env: Bindings,
  access: ts.PropertyAccessExpression,
  contract: ts.MethodSignature,
) {
  let create = value(checker, env, access.expression);
  if (file(access).startsWith('apps/api/src/routes/')) {
    // The generator passes one capability, e.g. { place: orders.place }.
    // A type-compatible stub or different method is not the selected operation.
    if (!ts.isObjectLiteralExpression(create) || create.properties.length !== 1) {
      return;
    }
    const projection = create.properties[0];
    if (
      !projection ||
      !ts.isPropertyAssignment(projection) ||
      !ts.isIdentifier(projection.name) ||
      projection.name.text !== access.name.text ||
      !ts.isPropertyAccessExpression(projection.initializer) ||
      projection.initializer.name.text !== access.name.text
    ) {
      return;
    }
    create = value(checker, env, projection.initializer.expression);
  }
  if (!ts.isCallExpression(create)) {
    return;
  }
  const factory = sig(checker, create);
  if (!factory || !isOurs(factory) || !ts.isFunctionDeclaration(factory) || !factory.body || !factory.name) {
    return;
  }
  const returns: Array<ts.ReturnStatement> = [];
  function collect(node: ts.Node) {
    if (ts.isFunctionLike(node)) {
      return;
    }
    if (ts.isReturnStatement(node)) {
      returns.push(node);
    }
    ts.forEachChild(node, collect);
  }
  collect(factory.body);
  const object = returns[0]?.expression;
  if (
    returns.length !== 1 ||
    !object ||
    !ts.isObjectLiteralExpression(object) ||
    object.properties.some((m) => ts.isSpreadAssignment(m) || ts.isComputedPropertyName(m.name))
  ) {
    return;
  }
  const members = object.properties.filter(
    (m) => m.name && ts.isIdentifier(m.name) && m.name.text === access.name.text,
  );
  const member = members[0];
  if (
    members.length !== 1 ||
    !member ||
    !ts.isPropertyAssignment(member) ||
    !ts.isArrowFunction(member.initializer)
  ) {
    return;
  }
  const arrow = member.initializer;
  const same = checker
    .getContextualType(arrow)
    ?.getCallSignatures()
    .some((s) => s.getDeclaration() === contract);
  if (!same) {
    return;
  }
  return {
    arrow,
    scope: bind(checker, env, factory, create),
    factory: factory.name.text,
    wiring: at(create),
  };
}

const operations = new Map([
  ['insertInto', 'INSERT'],
  ['selectFrom', 'SELECT'],
  ['updateTable', 'UPDATE'],
  ['deleteFrom', 'DELETE'],
]);
function sqlStep(
  checker: ts.TypeChecker,
  env: Bindings,
  call: ts.CallExpression,
  parent: number,
): Step | undefined {
  // Start at an execution method to avoid reporting builders that are never executed.
  let cursor: ts.Expression = call;
  while (ts.isCallExpression(cursor) && ts.isPropertyAccessExpression(cursor.expression)) {
    const op = operations.get(methodName(cursor));
    if (op) {
      const db = value(checker, env, cursor.expression.expression);
      const table = literal(cursor.arguments[0]);
      const schema =
        ts.isCallExpression(db) && methodName(db) === 'withSchema' ? literal(db.arguments[0]) : undefined;
      if (schema && table && /^[a-z][a-z0-9_]*$/.test(schema) && /^[a-z][a-z0-9_]*$/.test(table)) {
        return {
          kind: 'sql',
          label: op + ' ' + schema + '.' + table,
          at: at(cursor.expression.name),
          parent,
          schemaAt: at(db),
        };
      }
      break;
    }
    cursor = cursor.expression.expression;
  }
  return undefined;
}

function inspect(
  checker: ts.TypeChecker,
  route: ts.CallExpression,
  method: string,
  path: string,
  bindings: Bindings,
  registrations: Array<string>,
): Flow {
  const steps: Array<Step> = [
    { kind: 'route', label: method + ' ' + path, at: at(route), parent: null, registrations },
  ];
  const problems: Array<string> = [];
  const fail = (node: ts.Node, reason: string) => {
    problems.push(at(node) + ' ' + reason);
  };
  function visit(body: ts.Node, env: Bindings, parent: number, depth: number) {
    if (depth > 18 || steps.length > 120) {
      fail(body, 'Traversal limit reached');
      return;
    }
    function walk(node: ts.Node) {
      if (ts.isFunctionLike(node)) {
        // An arbitrary higher-order function can invoke a closure later or
        // never. Do not silently hide module calls or SQL inside that closure.
        function checkNested(child: ts.Node) {
          if (ts.isCallExpression(child)) {
            const called = sig(checker, child);
            if (!called || isOurs(called) || /^execute(?:TakeFirst(?:OrThrow)?)?$/.test(methodName(child))) {
              fail(child, 'Move the operation or SQL out of the nested callback into a direct call');
            }
          }
          ts.forEachChild(child, checkNested);
        }
        ts.forEachChild(node, checkNested);
        return;
      }
      ts.forEachChild(node, walk);
      if (!ts.isCallExpression(node) || steps.length > 120) {
        return;
      }
      const callee = node.expression;
      const decl = sig(checker, node);
      if (!decl) {
        fail(node, 'Unresolved call');
        return;
      }
      if (!isOurs(decl)) {
        if (/^execute(?:TakeFirst(?:OrThrow)?)?$/.test(methodName(node)) && file(decl).includes('/kysely/')) {
          const sql = sqlStep(checker, env, node, parent);
          if (sql) {
            steps.push(sql);
          } else {
            fail(node, 'Unresolved Kysely table or schema');
          }
        }
        return;
      }
      if (ts.isFunctionDeclaration(decl) && decl.body && decl.name) {
        const index =
          steps.push({ kind: 'call', label: decl.name.text, at: at(node), target: at(decl), parent }) - 1;
        visit(decl.body, bind(checker, env, decl, node), index, depth + 1);
      } else if (
        ts.isPropertyAccessExpression(callee) &&
        ts.isMethodSignature(decl) &&
        ts.isInterfaceDeclaration(decl.parent)
      ) {
        const impl = implementation(checker, env, callee, decl);
        if (!impl) {
          fail(node, 'Cannot bind public method to one factory');
          return;
        }
        const index =
          steps.push({
            kind: 'port',
            label: decl.parent.name.text + '.' + callee.name.text,
            at: at(node),
            contract: at(decl),
            target: at(impl.arrow),
            parent,
            factory: impl.factory,
            wiring: impl.wiring,
          }) - 1;
        visit(impl.arrow.body, bind(checker, impl.scope, impl.arrow, node), index, depth + 1);
      } else if (ts.isIdentifier(callee)) {
        const fn = value(checker, env, callee);
        if (!ts.isArrowFunction(fn)) {
          fail(node, 'Unresolved callback');
          return;
        }
        const index =
          steps.push({ kind: 'callback', label: callee.text, at: at(node), target: at(fn), parent }) - 1;
        visit(fn.body, bind(checker, env, fn, node), index, depth + 1);
      } else {
        fail(node, 'Unsupported local call');
      }
    }
    walk(body);
  }
  const handler = route.arguments.at(-1);
  if (handler && ts.isArrowFunction(handler)) {
    visit(handler.body, bindings, 0, 0);
    if (!steps.some((step) => step.kind === 'port' && step.parent === 0)) {
      fail(handler, 'Expected a direct call to the injected public operation');
    }
  } else {
    fail(route, 'Expected an inline handler');
  }
  if (steps.length > 120) {
    fail(route, 'Traversal limit reached');
  }
  return { method, path, steps, problems };
}

// Follow only the supported synchronous registration path. Scanning every
// source file would include unused plugins and handlers behind dead branches.
function directCalls(fn: ts.FunctionDeclaration) {
  const calls: Array<ts.CallExpression> = [];
  for (const statement of fn.body?.statements ?? []) {
    if (ts.isReturnStatement(statement) || ts.isThrowStatement(statement)) {
      break;
    }
    if (ts.isExpressionStatement(statement) && ts.isCallExpression(statement.expression)) {
      calls.push(statement.expression);
    }
  }
  return calls;
}

function registeredFlows(checker: ts.TypeChecker, build: ts.FunctionDeclaration) {
  const flows: Array<Flow> = [];
  const rootScope: Bindings = new Map();
  for (const install of directCalls(build)) {
    const registry = sig(checker, install);
    const server = install.arguments[0];
    if (
      !server ||
      !registry ||
      !ts.isFunctionDeclaration(registry) ||
      file(registry) !== 'apps/api/src/routes.generated.ts' ||
      registry.name?.text !== 'registerRoutes'
    ) {
      continue;
    }
    const api = value(checker, rootScope, server);
    const scope = bind(checker, rootScope, registry, install);
    for (const registration of directCalls(registry)) {
      const mount = sig(checker, registration);
      if (
        !mount ||
        !ts.isFunctionDeclaration(mount) ||
        !/^apps\/api\/src\/routes\/\w+\/\w+\.route\.ts$/.test(file(mount))
      ) {
        continue;
      }
      const bindings = bind(checker, scope, mount, registration);
      for (const route of directCalls(mount)) {
        const method = methodName(route).toUpperCase();
        const path = literal(route.arguments[0]);
        const decl = sig(checker, route);
        if (
          !ts.isPropertyAccessExpression(route.expression) ||
          value(checker, bindings, route.expression.expression) !== api ||
          !/^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/.test(method) ||
          !path ||
          !/^\/[a-zA-Z0-9_:/.-]{0,150}$/.test(path) ||
          !decl ||
          !file(decl).includes('/fastify/')
        ) {
          continue;
        }
        flows.push(inspect(checker, route, method, path, bindings, [at(install), at(registration)]));
      }
    }
  }
  return flows;
}

export function analyze(): Array<Flow> {
  const entry = join(root, 'apps/api/src/app.ts');
  const program = ts.createProgram([entry], {
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    target: ts.ScriptTarget.ES2023,
    strict: true,
    skipLibCheck: true,
    noEmit: true,
    types: ['node'],
    customConditions: ['harness-source'],
    typeRoots: [join(root, 'node_modules/@types')],
  });
  const source = program.getSourceFile(entry);
  if (!source || program.getSyntacticDiagnostics().length || program.getSemanticDiagnostics().length) {
    throw new Error('[FLOW-002] Cannot resolve current sources. Run pnpm check:types.');
  }
  for (const node of source.statements) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === 'buildApi' && node.body) {
      return registeredFlows(program.getTypeChecker(), node);
    }
  }
  throw new Error('[FLOW-002] Expected a named buildApi function in apps/api/src/app.ts.');
}
