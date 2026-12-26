// Source-only analysis of the starter's explicit Fastify and Kysely conventions.
// Function bindings follow symbol identity at each call site, never just a method name.
import { join, relative } from 'node:path';
import ts from 'typescript';
import { root } from '../graph/snapshot.ts';

type Step = {
  kind: 'route' | 'port' | 'call' | 'callback' | 'document' | 'effect' | 'external' | 'sql';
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
const inDocuments = (node: ts.Node) => file(node) === 'packages/documents/src/documents.ts';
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

function functionOf(checker: ts.TypeChecker, env: Bindings, expr: ts.Expression) {
  const fn = value(checker, env, expr);
  if (ts.isArrowFunction(fn)) {
    return fn;
  }
  const symbol = checker.getSymbolAtLocation(fn);
  const decl = symbol && (symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol).valueDeclaration;
  return decl && ts.isFunctionDeclaration(decl) && decl.body ? decl : undefined;
}

// What documents.document('orders', readOrder) describes, also through with({ product: products.at(id) }).
type Kind = { table: string; look: ts.Expression; opened: ts.CallExpression; others: Array<Kind> };
function kindOf(checker: ts.TypeChecker, env: Bindings, expr: ts.Expression): Kind | undefined {
  const call = value(checker, env, expr);
  const decl = ts.isCallExpression(call) && sig(checker, call);
  if (!ts.isCallExpression(call) || !ts.isPropertyAccessExpression(call.expression) || !decl || !inDocuments(decl)) {
    return;
  }
  const from = call.expression.expression;
  const [first, look] = call.arguments;
  if (methodName(call) === 'with') {
    const kind = kindOf(checker, env, from);
    const named = first && value(checker, env, first);
    if (!kind || !named || !ts.isObjectLiteralExpression(named)) {
      return;
    }
    const others = named.properties.map((p) => {
      const place = ts.isPropertyAssignment(p) && value(checker, env, p.initializer);
      return place && ts.isCallExpression(place) && ts.isPropertyAccessExpression(place.expression)
        ? kindOf(checker, env, place.expression.expression)
        : undefined;
    });
    return others.every((other) => other !== undefined) ? { ...kind, others } : undefined;
  }
  const opened = value(checker, env, from);
  const schema = ts.isCallExpression(opened) ? literal(opened.arguments[1]) : undefined;
  const table = literal(first);
  return methodName(call) === 'document' && ts.isCallExpression(opened) && schema && table && look
    ? { table: schema + '.' + table, look, opened, others: [] }
    : undefined;
}

// The transaction is the first parameter of a look and the property tx of a write. It leads back to openDocuments,
// which names the schema.
function withTransaction(checker: ts.TypeChecker, env: Bindings, fn: ts.SignatureDeclaration, opened: ts.CallExpression) {
  const scope = new Map(env);
  const name = fn.parameters[0]?.name;
  const tx = name && ts.isObjectBindingPattern(name)
    ? name.elements.find((e) => (e.propertyName ?? e.name).getText() === 'tx')?.name
    : name;
  const symbol = tx && checker.getSymbolAtLocation(tx);
  if (symbol) {
    scope.set(symbol, opened);
  }
  return scope;
}

// A function handed to buildApi, such as a payment. What it does is decided outside this code.
function isGiven(checker: ts.TypeChecker, env: Bindings, expr: ts.Expression) {
  const end = value(checker, env, expr);
  const decl = ts.isIdentifier(end) ? checker.getSymbolAtLocation(end)?.valueDeclaration : undefined;
  return decl !== undefined && ts.isParameter(decl);
}

// fetch, a payment library and everything else that answers later. Only PostgreSQL and the language itself may do that in a save.
function waitsOutside(checker: ts.TypeChecker, node: ts.CallExpression, decl: ts.SignatureDeclaration) {
  const from = file(decl);
  const language = ts.isInterfaceDeclaration(decl.parent) && /^(Promise|Array)/.test(decl.parent.name.text);
  return !language && !from.includes('/kysely/') && checker.getTypeAtLocation(node).getSymbol()?.getName() === 'Promise';
}

// The function that performs an effect, or the name of one that was given from outside.
function performer(checker: ts.TypeChecker, env: Bindings, opened: ts.CallExpression, name?: string) {
  const all = opened.arguments[2] && value(checker, env, opened.arguments[2]);
  const property = all && ts.isObjectLiteralExpression(all) ? all.properties.find((p) => p.name?.getText() === name) : undefined;
  if (property && ts.isShorthandPropertyAssignment(property)) {
    const symbol = checker.getShorthandAssignmentValueSymbol(property);
    const decl = symbol?.valueDeclaration;
    const written = (symbol && env.get(symbol)) ?? (decl && ts.isVariableDeclaration(decl) ? decl.initializer : undefined);
    return written ? (functionOf(checker, env, written) ?? (isGiven(checker, env, written) ? written : undefined)) : undefined;
  }
  if (!property || !ts.isPropertyAssignment(property)) {
    return;
  }
  const { initializer } = property;
  return functionOf(checker, env, initializer) ?? (isGiven(checker, env, initializer) ? initializer : undefined);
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
      const opened = ts.isCallExpression(db) ? sig(checker, db) : undefined;
      const schema = opened && inDocuments(opened) && ts.isCallExpression(db) ? literal(db.arguments[1]) : undefined;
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
  // Functions written as arguments. The ones that no followed call runs are checked at the end.
  const written = new Set<ts.Node>();
  const followed = new Set<ts.Node>();
  function checkUnfollowed(child: ts.Node) {
    if (ts.isCallExpression(child)) {
      const called = sig(checker, child);
      if (!called || isOurs(called) || /^execute(?:TakeFirst(?:OrThrow)?)?$/.test(methodName(child))) {
        fail(child, 'Move the operation or SQL out of the nested callback into a direct call');
      }
    }
    ts.forEachChild(child, checkUnfollowed);
  }
  let planned: Array<ts.CallExpression> = [];
  // open, create and save of @app/documents: what they read, what write changes and, after the save, what later left.
  function followDocument(node: ts.CallExpression, action: ts.PropertyAccessExpression, env: Bindings, parent: number, depth: number) {
    const kind = kindOf(checker, env, action.expression);
    if (!kind) {
      fail(node, 'Cannot find the document. Use a const from documents.document() and with({ name: other.at(id) })');
      return;
    }
    const { opened } = kind;
    const index = steps.push({ kind: 'document', label: action.name.text + ' ' + kind.table, at: at(node), parent }) - 1;
    const follow = (expr: ts.Expression | undefined) => {
      const fn = expr && functionOf(checker, env, expr);
      if (!expr || !fn?.body) {
        fail(node, 'Unresolved function of ' + kind.table);
        return;
      }
      const name = ts.isFunctionDeclaration(fn) && fn.name?.text;
      const child = name ? steps.push({ kind: 'call', label: name, at: at(expr), target: at(fn), parent: index }) - 1 : index;
      followed.add(fn);
      visit(fn.body, withTransaction(checker, env, fn, opened), child, depth + 1);
    };
    follow(kind.look);
    if (action.name.text === 'open') {
      return;
    }
    for (const other of kind.others) {
      follow(other.look);
    }
    const outer = planned;
    planned = [];
    // write, then accept when create has one.
    follow(node.arguments[4]);
    if (node.arguments[5]) {
      follow(node.arguments[5]);
    }
    const effects = planned;
    planned = outer;
    for (const effect of effects) {
      const name = literal(effect.arguments[0]);
      const fn = performer(checker, env, opened, name);
      if (!fn || (ts.isFunctionLike(fn) && !fn.body)) {
        fail(effect, 'Name the effect literally, as in the object given to openDocuments');
        continue;
      }
      const child = steps.push({ kind: 'effect', label: 'later ' + name, at: at(effect), target: at(fn), parent: index }) - 1;
      if (ts.isFunctionLike(fn) && fn.body) {
        visit(fn.body, env, child, depth + 1);
      } else {
        steps.push({ kind: 'external', label: String(name), at: at(fn), parent: child });
      }
    }
  }
  function visit(body: ts.Node, env: Bindings, parent: number, depth: number) {
    if (depth > 18 || steps.length > 120) {
      fail(body, 'Traversal limit reached');
      return;
    }
    function walk(node: ts.Node) {
      if (ts.isFunctionLike(node)) {
        // Another function can invoke it later or never. Do not silently hide module calls or SQL inside it.
        written.add(node);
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
        } else if (waitsOutside(checker, node, decl)) {
          steps.push({ kind: 'external', label: callee.getText(), at: at(node), parent });
        }
        return;
      }
      if (inDocuments(decl)) {
        const name = ts.isPropertySignature(decl.parent) ? decl.parent.name.getText() : methodName(node);
        if (name === 'later') {
          planned.push(node);
        } else if (ts.isPropertyAccessExpression(callee) && ['open', 'create', 'save'].includes(name)) {
          followDocument(node, callee, env, parent, depth);
        } else if (!['with', 'at'].includes(name)) {
          fail(node, 'Unsupported call of documents');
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
        if (ts.isPropertyAccessExpression(fn) && kindOf(checker, env, fn.expression)) {
          followDocument(node, fn, env, parent, depth);
          return;
        }
        const known = functionOf(checker, env, callee);
        if (!known && isGiven(checker, env, callee)) {
          steps.push({ kind: 'external', label: callee.text, at: at(node), parent });
          return;
        }
        if (!known?.body) {
          fail(node, 'Unresolved callback');
          return;
        }
        followed.add(known);
        const index =
          steps.push({ kind: 'callback', label: callee.text, at: at(node), target: at(known), parent }) - 1;
        visit(known.body, bind(checker, env, known, node), index, depth + 1);
      } else {
        fail(node, 'Unsupported local call');
      }
    }
    walk(body);
  }
  const nearest = (index: number | null, kinds: Array<string>): Step | undefined => {
    const step = index === null ? undefined : steps[index];
    return !step || kinds.includes(step.kind) ? step : nearest(step.parent, kinds);
  };
  const within = (index: number | null, outer: number): boolean =>
    index !== null && (index === outer || within(steps[index]?.parent ?? null, outer));
  const writes = (port: number) =>
    steps.some((s) => s.kind === 'sql' && !s.label.startsWith('SELECT ') && within(s.parent, port));
  const handler = route.arguments.at(-1);
  if (handler && ts.isArrowFunction(handler)) {
    visit(handler.body, bindings, 0, 0);
    if (!steps.some((step) => step.kind === 'port' && step.parent === 0)) {
      fail(handler, 'Expected a direct call to the injected public operation');
    }
  } else {
    fail(route, 'Expected an inline handler');
  }
  for (const fn of written) {
    if (!followed.has(fn)) {
      ts.forEachChild(fn, checkUnfollowed);
    }
  }
  if (steps.length > 120) {
    fail(route, 'Traversal limit reached');
  }
  for (const [index, step] of steps.entries()) {
    if (step.kind === 'port' && nearest(step.parent, ['port', 'effect'])?.kind === 'port' && writes(index)) {
      problems.push(step.at + ' ' + step.label + ' writes in another module. Plan it with later(), so it is neither lost nor repeated');
    }
    if (step.kind === 'external' && nearest(step.parent, ['document', 'effect'])?.kind === 'document') {
      problems.push(step.at + ' ' + step.label + ' leaves this program inside a save that may still be undone. Plan it with later()');
    }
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
