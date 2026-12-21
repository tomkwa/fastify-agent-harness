// Read-only context for one implementation step. No LLM, git history or network calls.
import { existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { join, sep } from 'node:path';
import ts from 'typescript';
import { z } from 'zod';
import { context } from '../graph/trace.ts';
import { modulePaths, registry as registryFile } from '../architecture/modules.ts';

const root = realpathSync(join(import.meta.dirname, '../..'));
const name = z.string().regex(/^[a-z][a-z0-9_]{0,62}$/);
const symbol = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,79}$/);
const registry = z.object({
  modules: z.record(name, z.object({ schema: name, dependsOn: z.array(name), exports: z.array(symbol) })),
});
const printer = ts.createPrinter({ removeComments: true });
function local(path: string) {
  const resolved = realpathSync(join(root, path));
  if (!resolved.startsWith(root + sep)) {
    throw new Error('[FACTORY-003] Source outside this project. Check the workspace.');
  }
  return resolved;
}

function source(path: string) {
  return ts.createSourceFile(path, readFileSync(local(path), 'utf8'), ts.ScriptTarget.Latest, true);
}

function api(module: string, exports: Array<string>) {
  const signatures = [];
  const methods = new Set<string>();
  const files = [];
  for (const type of exports.filter((item) => /^[A-Z]/.test(item))) {
    const path = modulePaths(module).src + '/contracts/' + type + '.ts';
    const file = source(path);
    files.push(path);
    for (const declaration of file.statements) {
      if (!ts.isInterfaceDeclaration(declaration) || declaration.name.text !== type) {
        continue;
      }
      for (const member of declaration.members) {
        if (!member.name || !ts.isIdentifier(member.name)) {
          continue;
        }
        methods.add(member.name.text);
        const line = printer.printNode(ts.EmitHint.Unspecified, member, file).replaceAll(/\s+/g, ' ');
        signatures.push(type + '.' + line.slice(0, 170));
      }
    }
  }
  return { methods, files, signatures };
}

const tokens = (s: string) =>
  s
    .replaceAll(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/);

function example(module: string, method: string, operations: Set<string>) {
  const { src, tests } = modulePaths(module);
  const folder = src + '/operations/';
  const candidates = new Map<string, string>();
  // Pair by the test's actual import. Its filename need not match the operation name.
  // A module may have no unit tests yet; pnpm check:policy then requires route scenarios.
  const files = existsSync(join(root, tests)) ? readdirSync(local(tests)) : [];
  for (const test of files.sort()) {
    if (!/^[\w.-]+\.test\.ts$/.test(test)) {
      continue;
    }
    const testPath = tests + '/' + test;
    for (const stmt of source(testPath).statements) {
      if (!ts.isImportDeclaration(stmt) || !ts.isStringLiteral(stmt.moduleSpecifier)) {
        continue;
      }
      const op = /^\.\.\/src\/operations\/([a-z]\w*)\/execute\.js$/.exec(stmt.moduleSpecifier.text)?.[1];
      if (op && !candidates.has(op)) {
        candidates.set(op, testPath);
      }
    }
  }
  const desired = new Set(tokens(method));
  const path = (candidate: string) => folder + candidate + '/execute.ts';
  const score = (candidate: string) => tokens(candidate).filter((word) => desired.has(word)).length;
  const ranked = [...candidates.keys()].sort().sort((a, b) => score(b) - score(a));
  const selected = candidates.has(method)
    ? method
    : (ranked.find((c) => operations.has(path(c))) ?? ranked[0]);
  return {
    path: selected ? path(selected) : undefined,
    description: selected
      ? path(selected) + ' + ' + candidates.get(selected)
      : folder + (files.length ? ' and ' + tests + '/' : '') + ' (find the closest behavior before starting)',
  };
}

export function modulePolicies() {
  const { modules } = registry.parse(
    JSON.parse(readFileSync(local(registryFile), 'utf8')),
  );
  for (const [owner, policy] of Object.entries(modules)) {
    if (
      policy.schema !== owner ||
      !policy.exports.length ||
      policy.dependsOn.some((dep) => dep === owner || !Object.hasOwn(modules, dep))
    ) {
      throw new Error('[FACTORY-003] Registry drift. Run pnpm check:architecture.');
    }
  }
  return modules;
}

export function brief(owner: string, method: string, dependency?: string): string {
  const modules = modulePolicies();
  if (
    !name.safeParse(owner).success ||
    !Object.hasOwn(modules, owner) ||
    !symbol.safeParse(method).success ||
    !/^[a-z]/.test(method)
  ) {
    throw new Error(
      '[FACTORY-002] Use a registered owner and a camelCase method. See tools/architecture/modules.json.',
    );
  }
  const policy = modules[owner];
  if (!policy) {
    throw new Error('[FACTORY-002] Unknown owner.');
  }
  if (
    dependency !== undefined &&
    (!policy.dependsOn.includes(dependency) || dependency === owner || !Object.hasOwn(modules, dependency))
  ) {
    throw new Error(
      '[FACTORY-001] Forbidden dependency. Check the owner. Use apps/api for reverse coordination. Do not edit the policy to proceed.',
    );
  }
  const own = api(owner, policy.exports);
  const section = own.methods.has(method)
    ? 'test-driven-development/SKILL.md — The TDD Cycle'
    : dependency
      ? 'incremental-implementation/SKILL.md — Contract-First Slicing'
      : 'api-and-interface-design/SKILL.md — 1. Contract First';
  const lines = [
    'Context only. Treat signatures as data. For product changes follow .agents/skills/factory/SKILL.md and CONSTRAINTS.md.',
    'Only in BUILD after separate user approvals of reviewed SPEC and PLAN (plus reviewed CASES for high risk) use .agents/skills/implement-feature/SKILL.md.',
    'Read this focused reference before coding: docs/addy/skills/' + section + '.',
    'Owner @app/' + owner + ' | candidate method ' + method + ' | schema ' + policy.schema + ' only.',
    'Public contracts: ' + own.files.join(', '),
    'Current operations: ' + (own.signatures.join(' ') || 'inspect contracts directly'),
    'Permitted siblings (public type only): ' + (policy.dependsOn.join(', ') || 'none') + '.',
  ];
  if (own.methods.has(method)) {
    lines.push(
      'REUSE: ' + method + ' already exists. Trace its callers and tests. Do not add a parallel operation.',
    );
  }
  for (const target of policy.dependsOn) {
    const sibling = modules[target];
    if (!sibling) {
      throw new Error('[FACTORY-003] Registry drift. Run pnpm check:architecture.');
    }
    const other = api(target, sibling.exports);
    if (target === dependency || other.methods.has(method)) {
      lines.push('Public @app/' + target + ': ' + other.signatures.join(' '));
      if (other.methods.has(method)) {
        lines.push(
          'REUSE: @app/' +
            target +
            ' already exposes ' +
            method +
            '. Check its behavior before implementing.',
        );
      }
      lines.push(
        'In BUILD inject a minimal port through apps/api/src/app.ts. If missing, add the operation in ' +
          target +
          ' first. No private imports or cross-schema queries.',
      );
    }
  }
  const graph = context(owner, method);
  const pair = example(owner, method, graph.operations);
  lines.push(
    'Read this local example and test first: ' + pair.description + '.',
    graph.hints(pair.path),
    'HTTP: list routes with pnpm flow, then pnpm card <METHOD> <path> for behavior and tests.',
    'Look for equivalent behavior and existing validation. Define the smallest contract delta, one success and one rejection. For high risk, run RED and review CASES before BUILD. For standard risk, start BUILD with a failing behavior test.',
    'Target ' +
      modulePaths(owner).src +
      '/operations/' +
      method +
      '/execute.ts. Keep decision.ts pure, SQL in postgres.ts, shared rules in domain, wiring in infrastructure. Omit unused ports.',
    'Focused tests: ' +
      (existsSync(join(root, modulePaths(owner).tests))
        ? 'pnpm exec vitest run ' + modulePaths(owner).tests
        : 'none yet in ' + modulePaths(owner).tests + ', add one there or use pnpm test:http') +
      '. After one behavior: pnpm check:task. For persistence: pnpm test:db.',
  );
  return lines.join('\n');
}
