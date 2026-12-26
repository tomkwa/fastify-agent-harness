import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs';
import { posix } from 'node:path';
import ts from 'typescript';

import { z } from 'zod';
import { modulePaths, registry as manifest, registrySchema, validName } from './modules.ts';

const read = <T>(file: string, schema: z.ZodType<T>): T =>
  schema.parse(JSON.parse(readFileSync(file, 'utf8')));
const { modules, libraries } = read(manifest, registrySchema);
function getPolicy(name: string) {
  const value = modules[name];
  if (!value) {
    throw new Error('[ARCH-008] Unknown module: ' + name);
  }
  return value;
}
const pkgSchema = z.object({
  name: z.string(),
  type: z.string(),
  imports: z.unknown().optional(),
  exports: z.unknown().optional(),
  dependencies: z.record(z.string(), z.string()),
});
const tsSettings = z.object({
  compilerOptions: z.object({
    strict: z.boolean().optional(),
    paths: z.unknown().optional(),
    baseUrl: z.string().optional(),
    moduleResolution: z.string().optional(),
    noUncheckedIndexedAccess: z.boolean().optional(),
    exactOptionalPropertyTypes: z.boolean().optional(),
    noCheck: z.boolean().optional(),
    strictNullChecks: z.boolean().optional(),
  }),
});
const workspaceSchema = tsSettings.extend({
  extends: z.string(),
  references: z.array(z.object({ path: z.string() })),
});
const baseOptions = read('tsconfig.base.json', tsSettings).compilerOptions;
const names = Object.keys(modules);
const allowed = new Set(names);
const observed = new Map(names.map((name) => [name, new Set<string>()]));
const failures = new Set<string>();
const fail = (id: string, file: string, fix: string) => {
  failures.add('[' + id + '] ' + file + ' — ' + fix);
};
const sameSet = (left: Array<string>, right: Array<string>) =>
  [...left].sort().join('\0') === [...right].sort().join('\0');

// Reject bidirectional dependencies even if different files are involved.
function checkDAG(graph: Map<string, Set<string>>, label: string) {
  const done = new Set<string>();
  function visit(name: string, path: Array<string>) {
    if (path.includes(name)) {
      fail('ARCH-003', label, [...path, name].join(' -> ') + '. Move coordination into apps/api.');
      return;
    }
    if (done.has(name)) {
      return;
    }
    for (const dep of graph.get(name) ?? []) {
      visit(dep, [...path, name]);
    }
    done.add(name);
  }
  for (const name of names) {
    visit(name, []);
  }
}

const directoryNames = (dir: string) =>
  readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() || e.isSymbolicLink())
    .map((e) => e.name);
const only = (left: Array<string>, right: Array<string>) => left.filter((name) => !right.includes(name));
if (!names.length) {
  fail('ARCH-008', manifest, 'Register each package exactly once and remove unregistered modules.');
}
for (const name of only(directoryNames('packages'), [...names, ...libraries])) {
  fail('ARCH-008', 'packages/' + name, 'Module ' + name + ' has a package but no entry in ' + manifest + '.');
}
for (const name of only(names, directoryNames('packages'))) {
  fail('ARCH-008', manifest, 'Module ' + name + ' is registered but has no package in packages/' + name + '.');
}
if (!sameSet(directoryNames('apps'), ['api'])) {
  fail('ARCH-008', 'apps', 'Only apps/api is a registered composition root.');
}
for (const [name, spec] of Object.entries(modules)) {
  if (
    !validName(name) ||
    spec.schema !== name ||
    spec.dependsOn.some((dep) => !allowed.has(dep)) ||
    !spec.exports.length
  ) {
    fail('ARCH-008', manifest, 'Use valid module names of at most 57 characters, matching schemas and registered dependencies.');
  }
}
checkDAG(new Map(names.map((n) => [n, new Set(getPolicy(n).dependsOn)])), manifest);

// The SQL preflight enforces this starter's transaction convention. Real privileges are tested separately.
const migrations = 'db/migrations';
for (const name of only(directoryNames(migrations), names)) {
  fail('DB-002', migrations + '/' + name, 'Migration directory ' + name + ' has no registered module.');
}
for (const name of only(names, directoryNames(migrations))) {
  fail('DB-002', migrations + '/' + name, 'Module ' + name + ' has no migration directory.');
}
const bootstrap = readFileSync('db/compose-init.sql', 'utf8');
const tables = new Map(names.map((name) => [name, new Array<string>()]));
const declared = new Set<string>();
for (const name of names) {
  const folder = modulePaths(name).migrations;
  if (!existsSync(folder)) {
    continue;
  }
  const entries = readdirSync(folder).sort();
  if (!entries.length) {
    fail('DB-002', folder, 'Create the initial migration.');
  }
  for (const entry of entries) {
    const file = folder + '/' + entry;
    if (!/^\d{3,}-[a-z0-9-]+\.sql$/.test(entry) || !lstatSync(file).isFile()) {
      fail('DB-002', file, 'Use numbered SQL files, for example 001-tables.sql.');
      continue;
    }
    const ddl = readFileSync(file, 'utf8')
      .replaceAll(/--[^\n]*/g, '')
      .trim()
      .replaceAll(/\s+/g, ' ');
    for (const [, table] of ddl.matchAll(/\bCREATE (?:UNLOGGED )?TABLE (?:IF NOT EXISTS )?([\w".]+)/gi)) {
      tables.get(name)?.push(table ?? '');
    }
    for (const [, table] of ddl.matchAll(/\bdocuments\.is_(?:document|part|no_document)\( ?'([\w".]+)'/gi)) {
      declared.add(table ?? '');
    }
    if (
      !ddl.startsWith('BEGIN; SET LOCAL ROLE ' + modulePaths(name).owner + ';') ||
      !ddl.endsWith('COMMIT;') ||
      !bootstrap.includes('/opt/starter-' + file)
    ) {
      fail(
        'DB-002',
        file,
        'Run within BEGIN, SET LOCAL ROLE ' + modulePaths(name).owner + ' and COMMIT. Register in db/compose-init.sql.',
      );
    }
  }
}

// Tools derive every module from the registry, so a half-connected module must fail here by name
// instead of being skipped by the database, route or test tooling.
const text = (file: string) =>
  existsSync(file)
    ? readFileSync(file, 'utf8').replaceAll(/--[^\n]*|\/\*[\s\S]*?\*\/|(?:^|\s)#[^\n]*/g, ' ')
    : '';
// Identifiers in code, and the callee of each call, never comments or strings.
function identifiers(file: string) {
  const names = new Set<string>();
  const calls = new Set<string>();
  const visit = (node: ts.Node) => {
    if (ts.isIdentifier(node)) {
      names.add(node.text);
    }
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      calls.add(node.expression.text);
    }
    ts.forEachChild(node, visit);
  };
  if (existsSync(file)) {
    visit(ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true));
  }
  return { names, calls };
}
const app = identifiers('apps/api/src/app.ts');
const entries = ['apps/api/src/server.ts', 'apps/api/src/demo.ts'].map((file) => [file, identifiers(file)] as const);
// Statements hold only keywords and validated identifiers, so they need no escaping.
const has = (source: string, statement: string) =>
  new RegExp(String.raw`(?:^|\W)` + statement.split(' ').join(String.raw`\s+`) + String.raw`(?!\w)`, 'i').test(source);
const roles = text('db/00-roles.sql');
const contract = new Set(Object.keys(read('tools/routes/public.json', z.record(z.string(), z.unknown()))));
const rootRefs = new Set(
  read('tsconfig.json', z.object({ references: z.array(z.object({ path: z.string() })) })).references.map((ref) =>
    posix.normalize(ref.path),
  ),
);
const valid = names.filter(validName);
for (const [, role] of roles.matchAll(/\bCREATE\s+ROLE\s+(\w+)/gi)) {
  if (!valid.some((name) => [modulePaths(name).owner, modulePaths(name).login].includes(role ?? ''))) {
    fail('ARCH-014', 'db/00-roles.sql', 'Role ' + role + ' belongs to no registered module.');
  }
}
for (const [, schema] of roles.matchAll(/\bCREATE\s+SCHEMA\s+(\w+)/gi)) {
  if (!valid.includes(schema ?? '')) {
    fail('ARCH-014', 'db/00-roles.sql', 'Schema ' + schema + ' belongs to no registered module.');
  }
}
for (const id of [...contract].filter((key) => !valid.includes(key.split('.')[0] ?? ''))) {
  fail('ARCH-014', 'tools/routes/public.json', 'Route ' + id + ' belongs to no registered module.');
}
for (const name of valid) {
  const paths = modulePaths(name);
  const missing = (file: string, what: string) =>
    fail('ARCH-014', file, 'Module ' + name + ' is not fully connected: ' + what + '.');
  const lacking = (file: string, statements: Array<string>) => {
    const source = text(file);
    const absent = statements.filter((statement) => !has(source, statement));
    if (absent.length) {
      missing(file, 'missing ' + absent.join('; '));
    }
  };
  lacking('db/00-roles.sql', [
    'CREATE ROLE ' + paths.owner + ' NOLOGIN',
    'CREATE ROLE ' + paths.login + ' LOGIN',
    'CREATE SCHEMA ' + name + ' AUTHORIZATION ' + paths.owner,
    'GRANT USAGE ON SCHEMA ' + name + ' TO ' + paths.login,
    'ALTER DEFAULT PRIVILEGES FOR ROLE ' + paths.owner + ' IN SCHEMA ' + name,
  ]);
  lacking('db/01-documents.sql', ['GRANT USAGE ON SCHEMA documents TO ' + paths.owner]);
  lacking('db/compose-init.sql', ['ALTER ROLE ' + paths.login + ' PASSWORD']);
  lacking('compose.yaml', [paths.password]);
  const own = tables.get(name) ?? [];
  for (const table of own.filter((t) => t.replaceAll('"', '').split('.')[0] !== name || !t.includes('.'))) {
    missing(paths.migrations, 'table ' + table + ' is outside schema ' + name + ', so pnpm test:db would not probe it');
  }
  for (const table of own.filter((t) => !declared.has(t))) {
    missing(paths.migrations, 'table ' + table + ' is not declared, so a save could change it unseen. Add documents.is_document, ' +
      'documents.is_part or, with a reason, documents.is_no_document');
  }
  if (existsSync(paths.migrations) && !own.length) {
    missing(paths.migrations, 'no CREATE TABLE ' + name + '.<table>, so pnpm test:db has nothing to probe');
  }
  const routes = existsSync(paths.routes)
    ? readdirSync(paths.routes)
        .filter((file) => file.endsWith('.route.ts'))
        .map((file) => name + '.' + file.slice(0, -'.route.ts'.length))
    : [];
  for (const id of routes.filter((route) => !contract.has(route))) {
    missing(paths.routes, 'route ' + id + ' is not in the contract tools/routes/public.json');
  }
  for (const id of [...contract].filter((key) => key.startsWith(name + '.') && !routes.includes(key))) {
    missing('tools/routes/public.json', 'contract entry ' + id + ' has no ' + paths.routes + '/<method>.route.ts');
  }
  if (!getPolicy(name).exports.some((symbol) => /^create[A-Z]/.test(symbol) && app.calls.has(symbol))) {
    missing('apps/api/src/app.ts', 'apps/api does not call its create<Name> factory');
  }
  for (const [file, code] of entries.filter(([, code]) => !code.names.has(paths.env))) {
    missing(file, 'it does not read ' + paths.env + (code.names.size ? '' : ' (file missing)'));
  }
  if (!rootRefs.has(paths.package)) {
    missing('tsconfig.json', 'no project reference to ./' + paths.package);
  }
  const tests = existsSync(paths.tests) ? readdirSync(paths.tests, { recursive: true }).map(String) : [];
  if (!tests.some((file) => file.endsWith('.test.ts')) && !routes.length) {
    missing(paths.package, 'no tests. Add ' + paths.tests + '/<name>.test.ts or a route with card scenarios');
  }
}

// Compare normalized local paths, including type-only dependencies. A SQL
// adapter may share types with its operation but must not run a business rule.
function internalEdge(file: string, target: string, operation: RegExpExecArray | null, typeOnly: boolean) {
  const layer = file.split('/')[0];
  if (layer === 'contracts') {
    return target.startsWith('contracts/');
  }
  if (layer === 'domain') {
    return target.startsWith('domain/') || (typeOnly && target.startsWith('contracts/'));
  }
  if (layer === 'infrastructure') {
    return (
      /^(?:infrastructure|contracts)\//.test(target) ||
      /^operations\/\w+\/(?:execute|postgres)\.js$/.test(target)
    );
  }
  if (!operation) {
    return false;
  }
  const sibling = 'operations/' + operation[1] + '/';
  const part = operation[2];
  if (part === 'postgres') {
    return (
      typeOnly &&
      (/^(?:contracts|domain)\//.test(target) ||
        target === sibling + 'decision.js' ||
        target === sibling + 'execute.js')
    );
  }
  return (
    target.startsWith('domain/') ||
    (typeOnly && target.startsWith('contracts/')) ||
    (part === 'execute' && target === sibling + 'decision.js')
  );
}

function isTypeEdge(node: ts.Node) {
  return (
    ts.isImportTypeNode(node) ||
    (ts.isImportDeclaration(node) && node.importClause?.isTypeOnly === true) ||
    (ts.isExportDeclaration(node) && node.isTypeOnly)
  );
}

function isPublicContract(node: ts.Node, target: string) {
  if (!ts.isImportDeclaration(node) || !node.importClause?.isTypeOnly || node.importClause.name) {
    return false;
  }
  const imports = node.importClause.namedBindings;
  return (
    imports &&
    ts.isNamedImports(imports) &&
    imports.elements.every((item) => {
      const name = (item.propertyName ?? item.name).text;
      return /^[A-Z]/.test(name) && getPolicy(target).exports.includes(name);
    })
  );
}

// Neither the instance nor the request/reply wrappers may escape into a
// handler helper. In particular, app.inject() would bypass the port boundary.
function checkHandler(call: ts.CallExpression, at: (node: ts.Node) => string) {
  const member = call.expression;
  const handler = call.arguments[2];
  if (
    !ts.isPropertyAccessExpression(member) ||
    !ts.isIdentifier(member.expression) ||
    member.expression.text !== 'api' ||
    !handler ||
    !ts.isArrowFunction(handler)
  ) {
    return;
  }
  const fields = new Map<string, Array<string>>([['api', []]]);
  for (const [index, param] of handler.parameters.entries()) {
    if (!ts.isIdentifier(param.name) || param.initializer || param.dotDotDotToken) {
      fail('ARCH-013', at(param), 'Use plain request and reply parameters in HTTP handlers.');
      continue;
    }
    fields.set(
      param.name.text,
      index === 0 ? ['body', 'params', 'headers', 'query', 'id'] : ['code', 'send', 'header', 'status'],
    );
  }
  function visit(node: ts.Node) {
    if (ts.isIdentifier(node) && fields.has(node.text)) {
      const parent = node.parent;
      const access = ts.isPropertyAccessExpression(parent) && parent.expression === node;
      const key =
        (ts.isPropertyAccessExpression(parent) || ts.isPropertyAssignment(parent)) && parent.name === node;
      if (!key && !(access && fields.get(node.text)?.includes(parent.name.text))) {
        fail(
          'ARCH-013',
          at(node),
          'Pass plain request data only. Call the injected operation, never another HTTP route.',
        );
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(handler.body);
}

function inspect(file: string, owner: string, base: string) {
  const test = file.startsWith(base + '/tests/');
  const api = base === 'apps/api';
  const facade = !api && file === base + '/src/index.ts';
  const relative = file.slice((base + '/src/').length);
  const layer = relative.split('/')[0];
  const operation = /^operations\/([a-z][a-zA-Z0-9]{0,62})\/(execute|decision|postgres)\.ts$/.exec(relative);
  const route = /^routes\/([a-z][a-z0-9_]{0,62})\/[a-z][a-zA-Z0-9]{0,62}\.route\.ts$/.exec(relative);
  const bootstrap = api && ['app.ts', 'server.ts', 'demo.ts'].includes(relative);
  const http = api && !test && !bootstrap && relative !== 'routes.generated.ts';
  const text = readFileSync(file, 'utf8');
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const at = (node: ts.Node) =>
    file + ':' + (source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1);
  if (
    !test &&
    !api &&
    !facade &&
    !operation &&
    !['domain', 'contracts', 'infrastructure'].includes(layer ?? '')
  ) {
    fail(
      'ARCH-008',
      file,
      'Use operations/<method>/{execute,decision,postgres}.ts, domain, contracts or infrastructure.',
    );
  }
  if (operation && !existsSync(posix.join(posix.dirname(file), 'execute.ts'))) {
    fail('ARCH-008', file, 'Create execute.ts as the entry point of this operation.');
  }
  if (http && layer === 'routes' && (!route?.[1] || !allowed.has(route[1]))) {
    fail('ARCH-013', file, 'Use routes/<owner>/<method>.route.ts with a registered owner.');
  }
  if (
    /(@ts-(?:ignore|nocheck|expect-error)|(?:eslint|oxlint)-disable|jscpd:ignore|Stryker disable|knip-ignore)/i.test(
      text,
    )
  ) {
    fail('TS-004', file, 'Remove suppression. Fix the type, rule or test at its source.');
  }
  if (facade) {
    // Match exact name, origin and type/value. Prevent disguising a repository via "as".
    const exposed: Array<string> = [];
    for (const st of source.statements) {
      if (
        !ts.isExportDeclaration(st) ||
        !st.exportClause ||
        !ts.isNamedExports(st.exportClause) ||
        !st.moduleSpecifier ||
        !ts.isStringLiteral(st.moduleSpecifier)
      ) {
        fail(
          'ARCH-009',
          at(st),
          'Only explicit named re-exports of contracts and factories belong in index.ts.',
        );
        continue;
      }
      for (const item of st.exportClause.elements) {
        const name = item.name.text;
        const isType = st.isTypeOnly || item.isTypeOnly;
        const dir = isType ? 'contracts' : 'infrastructure';
        if (
          item.propertyName ||
          (!isType && !/^create[A-Z]/.test(name)) ||
          st.moduleSpecifier.text !== './' + dir + '/' + name + '.js'
        ) {
          fail(
            'ARCH-009',
            at(st),
            'Export contracts/<Type>.ts or infrastructure/create<Name>.ts. Keep storage private.',
          );
        }
        exposed.push(name);
      }
    }
    if (!sameSet(exposed, getPolicy(owner).exports)) {
      fail('ARCH-009', file, 'Restore the reviewed public API: ' + getPolicy(owner).exports.join(', '));
    }
  }

  function edge(spec: string, node: ts.Node) {
    const loc = at(node);
    const typeOnly = isTypeEdge(node);
    if (spec.startsWith('./') || spec.startsWith('../')) {
      const target = posix.normalize(posix.join(posix.dirname(file), spec));
      if (!api && !test && target === base + '/src/index.js') {
        fail('ARCH-005', loc, 'A module may not import its own facade. Import from a lower layer.');
      }
      if (!target.startsWith(base + '/src/') && !(test && target.startsWith(base + '/tests/'))) {
        fail('ARCH-001', loc, 'Relative path escapes this module. Use @app/<module> instead of ' + spec);
      }
      const local = target.slice((base + '/src/').length);
      if (http && !['errors.js', 'order.js', 'pricing.js', 'saving.js'].includes(local)) {
        fail('ARCH-013', loc, 'Use only HTTP helpers. Receive the owner operation from routes.generated.ts.');
      }
      if (!api && !test && !facade && !internalEdge(relative, local, operation, typeOnly)) {
        if (layer === 'contracts' || layer === 'domain') {
          fail(
            'ARCH-005',
            loc,
            'Keep contracts self-contained and domain rules pure. Move I/O into postgres.ts.',
          );
        } else {
          fail(
            'ARCH-006',
            loc,
            'Use your own decision.ts and inject ports in create<Name>. Share rules in domain.',
          );
        }
      }
      if (!/^[\w./-]+\.js$/.test(spec)) {
        fail(
          'ARCH-001',
          loc,
          'Use a local ESM path ending in .js. Do not use URLs, escapes or query strings.',
        );
      }
      return;
    }
    if (spec.startsWith('@app/')) {
      const target = spec.slice(5);
      if (!api && libraries.includes(target)) {
        if (!typeOnly && layer !== 'infrastructure') {
          fail('ARCH-002', loc, 'Only the module factory opens documents. Elsewhere import the type.');
        }
        return;
      }
      if (!allowed.has(target) || target === owner) {
        fail(
          'ARCH-001',
          loc,
          'Use a public @app/<name> import for other modules and local paths internally: ' + spec,
        );
        return;
      }
      if (api && !test && relative !== 'app.ts') {
        if (!isPublicContract(node, target) || (http && route?.[1] !== target)) {
          fail(
            'ARCH-013',
            loc,
            'Import only the named public type of the route owner. Construct modules in app.ts.',
          );
        }
      } else if (!api && !test) {
        observed.get(owner)?.add(target);
        // Keep construction and credentials at the composition root.
        if (!isPublicContract(node, target)) {
          fail(
            'ARCH-002',
            loc,
            'Import the public type and inject the service at apps/api. Do not construct sibling clients.',
          );
        }
      }
      const receivesPort = operation?.[2] === 'execute' || layer === 'infrastructure';
      if (!api && (!getPolicy(owner).dependsOn.includes(target) || (!test && !receivesPort))) {
        fail(
          'ARCH-002',
          loc,
          'Use a registered type in execute.ts or its factory. Move wiring to apps/api: ' + spec,
        );
      }
      return;
    }
    if (api && spec === 'fastify') {
      if (!test && relative !== 'app.ts' && !typeOnly) {
        fail('ARCH-013', loc, 'Only app.ts constructs Fastify. Use import type in route declarations.');
      }
      return;
    }
    if (test && spec === 'vitest') {
      return;
    }
    if (['pg', 'kysely'].includes(spec)) {
      const typedSql = operation?.[2] === 'postgres' && spec === 'kysely' && typeOnly;
      if (!typedSql) {
        fail(
          'ARCH-010',
          loc,
          'Only @app/documents connects to the database. Use import type from kysely in postgres.ts.',
        );
      }
      return;
    }
    fail(
      'ARCH-007',
      loc,
      'Unreviewed external import ' + spec + '. Use an existing port or request a policy change.',
    );
  }

  function visit(node: ts.Node) {
    if (!test && !api && ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const method = node.expression.name.text;
      const arg = node.arguments[0];
      const literal = arg && ts.isStringLiteralLike(arg) ? arg.text : '';
      if (method === 'withSchema' && (layer !== 'infrastructure' || literal !== owner)) {
        fail('DB-003', at(node), 'Bind the literal schema ' + owner + ' only in its module factory.');
      }
      if (
        [
          'selectFrom',
          'insertInto',
          'updateTable',
          'deleteFrom',
          'innerJoin',
          'leftJoin',
          'rightJoin',
          'fullJoin',
        ].includes(method) &&
        (operation?.[2] !== 'postgres' || !/^[a-z][a-z0-9_]{0,62}$/.test(literal))
      ) {
        fail(
          'DB-003',
          at(node),
          'Query an unqualified local table in postgres.ts. Use a public port for foreign data.',
        );
      }
      if (
        (layer === 'infrastructure' || operation?.[2] === 'postgres') &&
        ['query', 'executeQuery'].includes(method)
      ) {
        fail(
          'DB-003',
          at(node),
          'Use the schema-bound typed Kysely builder in postgres.ts, without raw queries.',
        );
      }
    }
    // Also as a column, an alias or the target of a merge.
    if (operation?.[2] === 'postgres' && ts.isStringLiteralLike(node) && /^(?:saves|effects)\b/.test(node.text)) {
      fail('DB-003', at(node), 'Only @app/documents writes and reads saves and effects. Plan an effect with later().');
    }
    if (http && ts.isCallExpression(node)) {
      checkHandler(node, at);
    }
    if (http && ts.isPropertyAccessExpression(node) && ['inject', 'getDecorator'].includes(node.name.text)) {
      fail(
        'ARCH-013',
        at(node),
        'Receive a projected operation. Never access services via another route or decorator.',
      );
    }
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteralLike(node.moduleSpecifier)
    ) {
      edge(node.moduleSpecifier.text, node);
    }
    if (
      ts.isImportTypeNode(node) &&
      ts.isLiteralTypeNode(node.argument) &&
      ts.isStringLiteral(node.argument.literal)
    ) {
      edge(node.argument.literal.text, node);
    }
    if (
      ts.isImportEqualsDeclaration(node) ||
      (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) ||
      (ts.isIdentifier(node) && ['require', 'createRequire', 'eval', 'Function'].includes(node.text))
    ) {
      fail('ARCH-011', at(node), 'Use explicit static ESM imports. Dynamic loading is disabled.');
    }
    if (
      !bootstrap &&
      ts.isIdentifier(node) &&
      ['process', 'globalThis', 'global', 'fetch', 'WebSocket', 'EventSource'].includes(node.text)
    ) {
      fail('ARCH-012', at(node), 'Inject configuration or I/O from the composition root.');
    }
    if (
      !test &&
      (operation || layer === 'infrastructure') &&
      (ts.isAsExpression(node) || ts.isTypeAssertionExpression(node)) &&
      node.type.getText(source) !== 'const'
    ) {
      fail(
        'TS-005',
        at(node),
        'Use a domain constructor or narrow the input. Do not relabel an unvalidated value.',
      );
    }
    if (ts.isCatchClause(node) && !node.block.statements.some(ts.isThrowStatement)) {
      fail(
        'QUALITY-003',
        at(node),
        'Propagate or translate errors explicitly. Do not silently return a fallback.',
      );
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}

function scan(dir: string, owner: string, base: string) {
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    const file = dir + '/' + item.name;
    if (item.isDirectory()) {
      scan(file, owner, base);
    } else if (!item.isFile() || !item.name.endsWith('.ts') || item.name.endsWith('.d.ts')) {
      fail(
        'ARCH-008',
        file,
        'Use regular TypeScript source files. Symlinks and unclassified files are forbidden.',
      );
    } else {
      inspect(file, owner, base);
    }
  }
}

for (const [base, owner] of [...names.map((n) => [modulePaths(n).package, n] as const), ['apps/api', ''] as const]) {
  const pkg = base + '/package.json';
  if (!existsSync(pkg)) {
    fail('ARCH-008', pkg, 'Restore missing package.');
    continue;
  }
  const p = read(pkg, pkgSchema);
  const config = read(base + '/tsconfig.json', workspaceSchema);
  const compiler = config.compilerOptions;
  const flags = { ...baseOptions, ...compiler };
  if (
    config.extends !== '../../tsconfig.base.json' ||
    flags.paths ||
    flags.baseUrl ||
    flags.moduleResolution !== 'NodeNext' ||
    flags.strict !== true ||
    flags.noUncheckedIndexedAccess !== true ||
    flags.exactOptionalPropertyTypes !== true ||
    flags.noCheck ||
    flags.strictNullChecks === false
  ) {
    fail(
      'HARNESS-001',
      base + '/tsconfig.json',
      'Preserve strict NodeNext workspace resolution and checks. Remove path aliases.',
    );
  }
  const expected = owner ? getPolicy(owner).dependsOn : names;
  const isModule = (path: string) => !libraries.some((name) => path === 'packages/' + name || path === '@app/' + name);
  const refs = config.references.map((r: { path: string }) => posix.join(base, r.path)).filter(isModule);
  if (
    !sameSet(
      refs,
      expected.map((n) => modulePaths(n).package),
    )
  ) {
    fail(
      'ARCH-002',
      base + '/tsconfig.json',
      'Match project references to the registered dependency graph: ' + expected.map((n) => modulePaths(n).package).join(', ') + '.',
    );
  }
  const deps = Object.keys(p.dependencies).filter((k) => k.startsWith('@app/') && isModule(k));
  if (
    !sameSet(
      deps,
      expected.map((n) => '@app/' + n),
    ) ||
    deps.some((d) => p.dependencies[d] !== 'workspace:*')
  ) {
    fail('ARCH-002', pkg, 'Align dependencies with ' + manifest + ' using workspace:*: ' + expected.map((n) => '@app/' + n).join(', ') + '.');
  }
  const entry = {
    '.': { 'harness-source': './src/index.ts', types: './dist/index.d.ts', import: './dist/index.js' },
  };
  if (
    p.name !== '@app/' + (owner || 'api') ||
    p.type !== 'module' ||
    p.imports ||
    (owner && JSON.stringify(p.exports) !== JSON.stringify(entry))
  ) {
    fail('ARCH-009', pkg, 'Restore the single public ESM entry. Remove subpath exports and import aliases.');
  }
  const src = base + '/src';
  if (
    !existsSync(src + (owner ? '/index.ts' : '/app.ts')) ||
    (owner && !existsSync(modulePaths(owner).migrations))
  ) {
    fail('ARCH-008', src, 'Restore the entry point and module migrations.');
  }
  for (const sub of ['src', 'tests']) {
    const path = base + '/' + sub;
    if (!existsSync(path)) {
      continue;
    }
    if (!lstatSync(path).isDirectory() || !lstatSync(base).isDirectory()) {
      fail('ARCH-008', path, 'Use real directories for the workspace and source tree.');
    } else {
      scan(path, owner, base);
    }
  }
}
checkDAG(observed, 'actual module imports');
if (failures.size) {
  process.stderr.write([...failures].join('\n') + '\nVerify: pnpm check:architecture\n');
  process.exitCode = 1;
} else {
  process.stdout.write(
    'Policy OK: ' +
      names.join(', ') +
      '. Explicit exports, module DAG, layers, imports and suppressions checked.\n',
  );
}
