import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs';
import { posix } from 'node:path';
import ts from 'typescript';

import { z } from 'zod';

const read = <T>(file: string, schema: z.ZodType<T>): T =>
  schema.parse(JSON.parse(readFileSync(file, 'utf8')));
const manifest = 'tools/architecture/modules.json';
const policy = z.strictObject({
  schema: z.string(),
  dependsOn: z.array(z.string()),
  exports: z.array(z.string()),
});
const { modules } = read(manifest, z.strictObject({ modules: z.record(z.string(), policy) }));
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
if (!names.length || !sameSet(directoryNames('packages'), names)) {
  fail('ARCH-008', manifest, 'Register each package exactly once and remove unregistered modules.');
}
if (!sameSet(directoryNames('apps'), ['api'])) {
  fail('ARCH-008', 'apps', 'Only apps/api is a registered composition root.');
}
for (const [name, spec] of Object.entries(modules)) {
  if (
    !/^[a-z][a-z0-9_]*$/.test(name) ||
    spec.schema !== name ||
    spec.dependsOn.some((dep) => !allowed.has(dep)) ||
    !spec.exports.length
  ) {
    fail('ARCH-008', manifest, 'Use valid module names, matching schemas and registered dependencies.');
  }
}
checkDAG(new Map(names.map((n) => [n, new Set(getPolicy(n).dependsOn)])), manifest);

// The SQL preflight enforces this starter's transaction convention. Real privileges are tested separately.
const migrations = 'db/migrations';
if (!sameSet(directoryNames(migrations), names)) {
  fail('DB-002', migrations, 'Use one migration directory for each registered module.');
}
const bootstrap = readFileSync('db/compose-init.sql', 'utf8');
for (const name of names) {
  const folder = migrations + '/' + name;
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
    if (
      !ddl.startsWith('BEGIN; SET LOCAL ROLE ' + name + '_owner;') ||
      !ddl.endsWith('COMMIT;') ||
      !bootstrap.includes('/opt/starter-' + file)
    ) {
      fail(
        'DB-002',
        file,
        'Run within BEGIN, SET LOCAL ROLE ' + name + '_owner and COMMIT. Register in db/compose-init.sql.',
      );
    }
  }
}

function inspect(file: string, owner: string, base: string) {
  const test = file.startsWith(base + '/tests/');
  const api = base === 'apps/api';
  const facade = !api && file === base + '/src/index.ts';
  const layer = file.slice((base + '/src/').length).split('/')[0];
  const text = readFileSync(file, 'utf8');
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const at = (node: ts.Node) =>
    file + ':' + (source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1);
  if (
    !test &&
    !api &&
    !facade &&
    !['domain', 'application', 'contracts', 'infrastructure'].includes(layer ?? '')
  ) {
    fail('ARCH-008', file, 'Move the source to domain, application, contracts or infrastructure.');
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
    if (spec.startsWith('./') || spec.startsWith('../')) {
      const target = posix.normalize(posix.join(posix.dirname(file), spec));
      if (!api && !test && target === base + '/src/index.js') {
        fail('ARCH-005', loc, 'A module may not import its own facade. Import from a lower layer.');
      }
      if (!target.startsWith(base + '/src/') && !(test && target.startsWith(base + '/tests/'))) {
        fail('ARCH-001', loc, 'Relative path escapes this module. Use @app/<module> instead of ' + spec);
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
      if (!allowed.has(target) || target === owner) {
        fail(
          'ARCH-001',
          loc,
          'Use a public @app/<name> import for other modules and local paths internally: ' + spec,
        );
        return;
      }
      if (!api && !test) {
        observed.get(owner)?.add(target);
        // Keep construction and credentials at the composition root.
        if (
          (ts.isImportDeclaration(node) && !node.importClause?.isTypeOnly) ||
          (ts.isExportDeclaration(node) && !node.isTypeOnly)
        ) {
          fail(
            'ARCH-002',
            loc,
            'Import the public type and inject the service at apps/api. Do not construct sibling clients.',
          );
        }
      }
      if (!api && (!getPolicy(owner).dependsOn.includes(target) || (!test && layer !== 'application'))) {
        fail(
          'ARCH-002',
          loc,
          'Use an allowed application dependency or move orchestration to apps/api: ' + spec,
        );
      }
      return;
    }
    if (api && spec === 'fastify') {
      return;
    }
    if (test && spec === 'vitest') {
      return;
    }
    if (['pg', 'kysely'].includes(spec)) {
      if (layer !== 'infrastructure' || api || test) {
        fail('ARCH-010', loc, 'Move database access behind the owning infrastructure adapter.');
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
    if (!api && ts.isIdentifier(node) && ['process', 'globalThis', 'fetch'].includes(node.text)) {
      fail('ARCH-012', at(node), 'Inject configuration or I/O from the composition root.');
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

for (const [base, owner] of [...names.map((n) => ['packages/' + n, n] as const), ['apps/api', ''] as const]) {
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
  const refs = config.references.map((r: { path: string }) => posix.join(base, r.path));
  if (
    !sameSet(
      refs,
      expected.map((n) => 'packages/' + n),
    )
  ) {
    fail('ARCH-002', base + '/tsconfig.json', 'Match project references to the registered dependency graph.');
  }
  const deps = Object.keys(p.dependencies).filter((k) => k.startsWith('@app/'));
  if (
    !sameSet(
      deps,
      expected.map((n) => '@app/' + n),
    ) ||
    deps.some((d) => p.dependencies[d] !== 'workspace:*')
  ) {
    fail('ARCH-002', pkg, 'Align dependencies with ' + manifest + ' using workspace:*.');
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
    (owner && !existsSync('db/migrations/' + owner))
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
