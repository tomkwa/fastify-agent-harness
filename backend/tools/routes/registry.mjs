import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { readModules } from '../architecture/modules.ts';

const upper = (s) => s[0].toUpperCase() + s.slice(1);
const sorted = (dir) => readdirSync(dir).sort();
function must(valid, fix) {
  if (!valid) {
    throw new Error('[ROUTE-001] ' + fix);
  }
}

function inspect(file, symbol) {
  const src = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const declarations = src.statements.filter((n) => ts.isFunctionDeclaration(n) && n.name?.text === symbol);
  const fn = declarations.at(0);
  const body = fn?.body?.statements;
  const call = body?.at(0)?.expression;
  must(declarations.length === 1 && fn.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
    && body?.length === 1 && ts.isExpressionStatement(body[0]) && ts.isCallExpression(call)
    && ts.isPropertyAccessExpression(call.expression) && call.expression.expression.getText(src) === 'api'
    && call.arguments.length === 3 && ts.isStringLiteral(call.arguments[0])
    && ts.isArrowFunction(call.arguments[2]),
  file + ' must export ' + symbol + '(api, owner) with a single api.post/get/…(literal, options, inlineHandler).');
  const method = call.expression.name.text.toUpperCase();
  const path = call.arguments[0].text;
  must(/^(GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS)$/.test(method) && /^\/[a-zA-Z0-9._:/-]{0,150}$/.test(path),
    file + ' needs a supported method and literal path.');
  return { method, path };
}

export function discover(root = '.') {
  const modules = Object.fromEntries(readModules(root).map((module) => [module.name, module]));
  const base = join(root, 'apps/api/src/routes');
  must(lstatSync(base).isDirectory(), 'Expected a routes directory.');
  const result = [];
  const paths = new Set();
  const symbols = new Set();
  for (const owner of sorted(base)) {
    const dir = join(base, owner);
    must(/^[a-z][a-z0-9_]{0,62}$/.test(owner) && Object.hasOwn(modules, owner)
      && lstatSync(dir).isDirectory(), 'Use a registered module under routes/: ' + owner);
    const contract = modules[owner].exports.filter((name) => /^[A-Z][a-zA-Z0-9]*$/.test(name));
    must(contract.length === 1, 'Expected one exported service interface for ' + owner);
    for (const name of sorted(dir)) {
      const file = join(dir, name);
      const operation = /^([a-z][a-zA-Z0-9]{0,62})\.route\.ts$/.exec(name)?.[1];
      must(operation && lstatSync(file).isFile(), file + ' must be a regular <method>.route.ts file.');
      const symbol = 'register' + upper(owner) + upper(operation);
      const { method, path } = inspect(file, symbol);
      const key = method + ' ' + path;
      must(!paths.has(key) && !symbols.has(symbol), 'Duplicate route or symbol: ' + key + ' ' + symbol);
      paths.add(key);
      symbols.add(symbol);
      result.push({ owner, operation, symbol, contract: contract[0], key, id: owner + '.' + operation });
    }
  }
  must(result.length > 0, 'No route files found.');
  return result;
}

export function render(routes) {
  const owners = new Map(routes.map((r) => [r.owner, r.contract]));
  const lines = [
    ...Array.from(owners, ([name, type]) => "import type { " + type + " } from '@app/" + name + "';"),
    "import type { FastifyInstance } from 'fastify';",
    ...routes.map((r) => "import { " + r.symbol + " } from './routes/" + r.owner + "/" + r.operation + ".route.js';"),
    '',
    'export function registerRoutes(api: FastifyInstance, ' + Array.from(owners, ([name,type]) => name + ': ' + type).join(', ') + ') {',
    ...routes.map((r) => '  ' + r.symbol + '(api, { ' + r.operation + ': ' + r.owner + '.' + r.operation + ' });'),
    '}',
    '',
  ];
  return lines.join('\n');
}

export function checkGenerated(routes, base = '.') {
  const target = join(base, 'apps/api/src/routes.generated.ts');
  must(lstatSync(target, { throwIfNoEntry: false })?.isFile()
    && readFileSync(target, 'utf8').replaceAll('\r\n','\n') === render(routes),
  'Stale or missing routes.generated.ts. Run pnpm routes:generate, inspect the projection and stage the file.');
}
