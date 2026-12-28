import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { readModules } from '../architecture/modules.ts';

// Change only an isolated copy. The dependency store is read-only to the tests.
const root = resolve(import.meta.dirname, '../..');
const dir = mkdtempSync(join(tmpdir(), 'module boundary '));
const raw = (f) => readFileSync(join(dir, f), 'utf8');
const put = (f, body) => {
  mkdirSync(dirname(join(dir, f)), { recursive: true });
  writeFileSync(join(dir, f), body);
};
const O = 'packages/orders/src/';
const B = 'packages/billing/src/';
const A = O + 'operations/place/';
const clean = { ...process.env, NO_COLOR: '1' };
for (const key of Object.keys(clean)) {
  if (key.startsWith('GIT_') || key === 'FORCE_COLOR') {
    delete clean[key];
  }
}
function exec(args, expected) {
  const result = spawnSync(process.execPath, args, {
    cwd: dir,
    timeout: 60_000,
    encoding: 'utf8',
    env: clean,
    maxBuffer: 8 * 1024 * 1024,
  });
  assert.ifError(result.error);
  const output = result.stdout + result.stderr;
  assert.notEqual(result.status, null, output);
  assert.equal(result.status === 0, !expected, args.join(' ') + '\n' + output);
  if (expected) {
    assert.match(output, expected);
  }
  return output;
}
const run = (name, pattern) => exec(['--run', name], pattern);

before(() => {
  for (const f of [
    'apps',
    'packages',
    'tools',
    'db',
    '.agents',
    '.claude',
    'AGENTS.md',
    '.cursor',
    '.codex',
    'package.json',
    'pnpm-workspace.yaml',
    'pnpm-lock.yaml',
    'compose.yaml',
    'tsconfig.base.json',
    'tsconfig.tests.json',
    'tsconfig.json',
    'knip.json',
    '.gitignore',
    'lefthook.yml',
    'vitest.config.ts',
    'stryker.config.json',
    'oxlint.config.ts',
    '.jscpd.json',
    '.dependency-cruiser.cjs',
  ]) {
    cpSync(join(root, f), join(dir, f), {
      recursive: true,
      filter: (file) => !/(^|\/)(node_modules|dist|\.git)$/.test(file),
    });
  }
  symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'), 'dir');
  for (const workspace of [...readModules(dir).map((module) => module.package), 'apps/api']) {
    const deps = JSON.parse(raw(workspace + '/package.json'));
    for (const name of Object.keys({ ...deps.dependencies, ...deps.devDependencies })) {
      const target = name.startsWith('@app/')
        ? join(dir, 'packages', name.slice(5))
        : join(root, workspace, 'node_modules', name);
      const link = join(dir, workspace, 'node_modules', name);
      mkdirSync(dirname(link), { recursive: true });
      symlinkSync(target, link, 'dir');
    }
  }
  // Keep the copied TS test project's build cache out of the linked dependencies.
  put('tsconfig.tests.json', raw('tsconfig.tests.json').replace('./node_modules/.cache/', './'));
  exec(['--run', 'build']);
});
after(() => rmSync(dir, { recursive: true, force: true }));

function probe(label, file, body, gate, expected) {
  void test(label, () => {
    const path = join(dir, file);
    let initial;
    try {
      initial = raw(file);
    } catch (error) {
      if (error.code !== 'ENOENT') {
        throw error;
      }
    }
    try {
      put(file, typeof body === 'function' ? body(initial) : body);
      run(gate, expected);
      if (gate === 'check:duplicates') {
        assert.ok(JSON.parse(raw('reports/duplicates/jscpd-report.json')).duplicates.length > 0);
      }
    } finally {
      if (initial !== undefined) {
        put(file, initial);
      } else {
        rmSync(path, { force: true });
      }
    }
  });
}
const policy = (label, file, body, id) => probe(label, file, body, 'check:policy', new RegExp(id));
const src = O + 'operations/probe/execute.ts';
void test('positive control: real workspace API, local imports, graph and lint are clean', () => {
  run('check:architecture');
  run('check:lint');
  run('check:dead');
  run('check:duplicates');
  exec([
    '--input-type=module',
    '-e',
    "import('./packages/orders/dist/index.js').then(m=>{if(typeof m.createOrders!=='function')process.exit(1)})",
  ]);
});

void test('native Node ESM refuses a private subpath of an installed sibling', () => {
  put('apps/api/probe.mjs', "import '@app/billing/dist/infrastructure/createBilling.js';");
  try {
    exec(['apps/api/probe.mjs'], /ERR_PACKAGE_PATH_NOT_EXPORTED/);
  } finally {
    rmSync(join(dir, 'apps/api/probe.mjs'));
  }
});

policy('deep package path', src, "import '@app/billing/src/contracts/Billing.js';", 'ARCH-001');
policy(
  'relative path to a private adapter',
  src,
  "import '../../../../billing/src/infrastructure/createBilling.js';",
  'ARCH-001',
);
policy(
  'relative path even to a public facade',
  src,
  "import '../../../../billing/src/index.js';",
  'ARCH-001',
);
policy(
  'type-only deep import',
  src,
  "import type { Billing } from '@app/billing/src/contracts/Billing';",
  'ARCH-001',
);
policy(
  'inline import type',
  src,
  "type B = import('../../../../billing/src/contracts/Billing.js').Billing;",
  'ARCH-001',
);
policy('dynamic literal import', src, "void import('@app/billing');", 'ARCH-011');
policy('computed dynamic import', src, "const mod='billing'; void import('@app/'+mod);", 'ARCH-011');
policy('CJS require', src, "const b = require('@app/billing/private');", 'ARCH-011');
policy('undeclared alias', src, "import '#backdoor';", 'ARCH-007');
policy(
  'reverse dependency creates module cycle without a file cycle',
  B + 'operations/reverse/execute.ts',
  "import type { Orders } from '@app/orders';",
  'ARCH-003.*actual module imports',
);
policy(
  'reverse dependency not on allowlist',
  B + 'operations/reverse/execute.ts',
  "import '@app/orders';",
  'ARCH-002',
);
policy(
  'domain cannot reach a public sibling API',
  O + 'domain/reverse.ts',
  "import '@app/billing';",
  'ARCH-002',
);
policy('HTTP framework belongs in the API only', src, "import {fastify} from 'fastify';", 'ARCH-007');
policy(
  'endpoint may not reach a private module file',
  'apps/api/src/probe.ts',
  "import {placeOrder} from '../../../packages/orders/src/operations/place/execute.js';",
  'ARCH-001',
);
policy('database inside an operation', src, "import pg from 'pg';", 'ARCH-010');
policy('legacy operation folder', O + 'application/bad.ts', 'export const x = 1;', 'ARCH-008');
policy('unclassified operation file', A + 'helper.ts', 'export const x = 1;', 'ARCH-008');
policy('execute importing SQL', A + 'execute.ts', "import './postgres.js';", 'ARCH-006');
policy(
  'decision reaching a public port',
  A + 'decision.ts',
  "import type {Billing} from '@app/billing';",
  'ARCH-002',
);
policy(
  'SQL executing the decision',
  A + 'postgres.ts',
  "import {verifyReplay} from './decision.js';",
  'ARCH-006',
);
policy('SQL creating a second pool', A + 'postgres.ts', "import pg from 'pg';", 'ARCH-010');
policy('raw SQL constructor', A + 'postgres.ts', "import {sql} from 'kysely';", 'ARCH-010');
policy('SQL in a factory', O + 'infrastructure/createOrders.ts', "db.selectFrom('orders');", 'DB-003');
policy(
  'wrong client schema',
  O + 'infrastructure/createOrders.ts',
  "client.withSchema('billing');",
  'DB-003',
);
policy('cross-schema SQL join', A + 'postgres.ts', "db.leftJoin('billing.invoices', 'id', 'id');", 'DB-003');
policy('raw SQL in factory', O + 'infrastructure/createOrders.ts', "pool.query('select 1');", 'DB-003');
policy(
  'pure operation importing a private type',
  src,
  "type Price = import('../place/decision.js').PricedOrder;",
  'ARCH-006',
);
policy(
  'pure operation importing a factory',
  src,
  "import '../../infrastructure/createOrders.js';",
  'ARCH-006',
);
policy('binding unverified money', src, 'const money = 1 as Payable;', 'TS-005');
policy('pure operation reaching a network client', src, 'void fetch(url);', 'ARCH-012');
policy('pure operation accessing global environment', src, 'const config = global.process.env;', 'ARCH-012');
policy(
  'domain reaching a decision',
  O + 'domain/bad.ts',
  "import '../operations/place/decision.js';",
  'ARCH-005',
);
policy(
  'indirectly reaching operations via contracts',
  O + 'contracts/bad.ts',
  "import '../operations/place/execute.js';",
  'ARCH-005',
);
const route = 'apps/api/src/routes/orders/probe.route.ts';
for (const [label, body] of [
  ['factory', "import { createOrders } from '@app/orders';"],
  ['factory as a type', "import type { createOrders as Make } from '@app/orders';"],
  ['inline import type', "type Make = typeof import('@app/orders').createOrders;"],
  ['foreign contract', "import type { Billing } from '@app/billing';"],
  ['composition root', "import '../../app.js';"],
  ['route registry', "import '../../routes.generated.js';"],
  ['another endpoint', "import './place.route.js';"],
]) {
  policy('route cannot import ' + label, route, body, 'ARCH-013');
}
policy('route cannot read credentials', route, 'const key = process.env.KEY;', 'ARCH-012');
policy(
  'helper cannot create clients',
  'apps/api/src/errors.ts',
  "import { createOrders } from '@app/orders';",
  'ARCH-013',
);
for (const bypass of ['api.inject(data)', 'req.server', "res['server']", 'const alias = api']) {
  policy(
    'handler cannot forward the request using ' + bypass,
    route,
    "api.post('/probe', {}, async (req, res) => { " + bypass + '; });',
    'ARCH-013',
  );
}
policy(
  'database import in API bootstrap',
  'apps/api/src/probe.ts',
  "import { Kysely } from 'kysely';",
  'ARCH-010',
);
policy('reading credentials in a module', src, 'const d = process.env.BILLING_DATABASE_URL;', 'ARCH-012');
policy('unknown layer', O + 'helper.ts', 'export const x = 1;', 'ARCH-008');
policy('JS outside TS classification', A + 'sneak.mjs', 'export const x = 1;', 'ARCH-008');
policy(
  'unreviewed private re-export',
  O + 'index.ts',
  (s) => s + "\nexport { repo } from './infrastructure/Repo.js';",
  'ARCH-009',
);
policy(
  'wildcard barrel',
  B + 'index.ts',
  (s) => s + "\nexport * from './infrastructure/createBilling.js';",
  'ARCH-009',
);
policy(
  'disguised public export',
  B + 'index.ts',
  (s) => s.replace('{ createBilling }', '{ repo as createBilling }'),
  'ARCH-009',
);
policy(
  'package exports wildcard',
  'packages/orders/package.json',
  (s) => {
    const pkg = JSON.parse(s);
    pkg.exports['./*'] = './dist/*';
    return JSON.stringify(pkg);
  },
  'ARCH-009',
);
policy(
  'workspace dependency drift',
  'packages/orders/package.json',
  (s) => s.replace('workspace:*', '*'),
  'ARCH-002',
);
policy(
  'declared cycle even without source imports',
  'tools/architecture/modules.json',
  (s) => {
    const registry = JSON.parse(s);
    registry.modules.billing.dependsOn = ['orders'];
    return JSON.stringify(registry);
  },
  'ARCH-003.*modules.json',
);
policy(
  'reuse of sibling factory outside the composition root',
  src,
  "import {createBilling} from '@app/billing';",
  'ARCH-002',
);
policy('domain reaches own package facade', O + 'domain/bad.ts', "import '../index.js';", 'ARCH-005');
policy(
  'shadow a workspace via paths',
  'packages/orders/tsconfig.json',
  (s) => {
    const config = JSON.parse(s);
    config.compilerOptions.paths = { '@app/billing': ['../billing/src/*'] };
    return JSON.stringify(config);
  },
  'HARNESS-001',
);
policy(
  'weaken compiler settings',
  'tsconfig.base.json',
  (s) => s.replace('"strict": true', '"strict": false'),
  'HARNESS-001',
);
policy(
  'wrong DDL role',
  'db/migrations/orders/001-orders.sql',
  (s) => s.replace('orders_owner', 'billing_owner'),
  'DB-002',
);
policy(
  'silent fallback',
  src,
  'export function execute() { try { task(); } catch { return null; } }',
  'QUALITY-003',
);
policy('disable a rule', src, '// oxlint-disable-next-line\nconst x = 2;', 'TS-004');
policy('suppress compilation error', src, '// @ts-ignore\nconst x = 2;', 'TS-004');
void test('unregistered shared workspace cannot bridge modules', () => {
  put('packages/shared/src/index.ts', "export * from '@app/billing';");
  try {
    run('check:policy', /ARCH-008/);
  } finally {
    rmSync(join(dir, 'packages/shared'), { recursive: true, force: true });
  }
});

probe(
  'dependency-cruiser resolves type-only imports to private TS source',
  src,
  "import type { Billing } from '../../../../billing/src/contracts/Billing.js';",
  'check:graph',
  /ARCH-001-private/,
);
probe(
  'dependency-cruiser sees ESM .js pointing to TS infrastructure',
  O + 'domain/bad.ts',
  "import '../infrastructure/createOrders.js';",
  'check:graph',
  /ARCH-005-domain/,
);
probe(
  'operation to infrastructure',
  src,
  "import '../../infrastructure/createOrders.js';",
  'check:graph',
  /ARCH-006-ports/,
);
probe(
  'private decisions cannot be shared between operations',
  src,
  "import '../place/decision.js';",
  'check:graph',
  /ARCH-006-private-operation/,
);
probe(
  'a route cannot reach the server root',
  route,
  "import '../../app.js';",
  'check:graph',
  /ARCH-013-http/,
);
probe(
  'file cycle within allowed module',
  O + 'domain/validateOrder.ts',
  (s) => s + "\nimport '../operations/place/execute.js';",
  'check:graph',
  /ARCH-003-file-cycle/,
);
probe('unresolved import', src, "import './not-real.js';", 'check:graph', /ARCH-004-unresolved/);
probe(
  'silent numeric fallback',
  src,
  'export const cost = (s: string) => Number(s) || 0;',
  'check:lint',
  /QUALITY-004/,
);
probe(
  'swallowed promise rejection',
  src,
  'export const read = Promise.reject(new Error()).catch(() => null);',
  'check:lint',
  /QUALITY-003/,
);
const spec = 'packages/orders/tests/probe.test.ts';
const weak = (label, body, rule) =>
  probe('test that cannot fail: ' + label, spec, "import { expect, it } from 'vitest';\n" + body, 'check:lint', rule);
weak('no assertion', "it('x', () => { Math.abs(1); });", /expect-expect/);
weak('vague matcher', "it('x', () => { expect(Math.abs(1)).toBeDefined(); });", /no-restricted-matchers/);
weak('assertion only in catch', "it('x', () => { try { Math.abs(1); } catch (error) { expect(error).toBe(1); } });", /no-conditional-expect/);
weak('skipped', "it.skip('x', () => { expect(Math.abs(1)).toBe(1); });", /no-disabled-tests/);
void test('positive control: assertions in a named helper are accepted', () => {
  put(spec, "import { expect, it } from 'vitest';\nfunction expectOne(n: number) { expect(n).toBe(1); }\nit('x', () => { expectOne(Math.abs(1)); });\n");
  try {
    run('check:lint');
  } finally {
    rmSync(join(dir, spec));
  }
});
probe('double cast', src, 'export const s = 4 as unknown as string;', 'check:lint', /TS-005/);
probe('explicit any', src, 'export const x: any = 1;', 'check:lint', /no-explicit-any/);
probe('floating promise', src, 'Promise.resolve(2);', 'check:lint', /no-floating-promises/);
probe(
  'type-proven redundant fallback',
  src,
  'export const total = (n: number) => n ?? 0;',
  'check:lint',
  /no-unnecessary-condition/,
);
probe('strict indexed access', src, 'export const x: string = Array<string>()[2];', 'build', /TS2322/);
probe('unused helper', src, 'export const obsoleteHelper = () => true;', 'check:dead', /probe\/execute\.ts/);
probe(
  'copy of existing code',
  src,
  () => raw(O + 'infrastructure/createOrders.ts'),
  'check:duplicates',
  /clone|duplicat/i,
);
probe(
  'skill drift',
  '.claude/skills/refactor/SKILL.md',
  (s) => s + 'changed\n',
  'check:skills',
  /Outdated Claude Code copy/,
);

void test('helper used only by tests must fail production scan', () => {
  put(src, 'export const obsoleteHelper = () => true;');
  const spec = 'packages/orders/tests/probe.test.ts';
  put(spec, "import {obsoleteHelper} from '../src/operations/probe/execute.js'; obsoleteHelper();");
  try {
    exec(['node_modules/knip/bin/knip.js']);
    exec(['node_modules/knip/bin/knip.js', '--production'], /probe\/execute\.ts/);
  } finally {
    rmSync(join(dir, src));
    rmSync(join(dir, spec));
  }
});

void test('weak green tests must fail the mutation threshold', () => {
  const spec = 'packages/orders/tests/placeOrder.test.ts';
  const original = raw(spec);
  try {
    put(
      spec,
      [
        "import {it, expect} from 'vitest';",
        "import {validateOrder} from '../src/domain/validateOrder.js';",
        "it('only checks one valid case', () => { expect(() => validateOrder('id', 42, 0)).not.toThrow(); });",
      ].join('\n'),
    );
    run('test');
    exec(
      ['--run', 'test:mutation', '--', '--mutate', 'packages/orders/src/domain/validateOrder.ts'],
      /below|lower than|less than|under.*threshold/i,
    );
    const report = JSON.parse(raw('reports/mutation/mutation.json'));
    const mutants = Object.values(report.files).flatMap((f) => f.mutants);
    assert.ok(mutants.some((m) => m.status === 'Survived'));
  } finally {
    put(spec, original);
  }
});

void test('one untested money branch fails even while the mutation score passes', () => {
  const rule = 'packages/orders/src/domain/probe.ts';
  put(rule, 'export const fee = (cents: number, pct: number) =>\n  Math.floor((cents * pct + (pct === 37 ? 0 : 50)) / 100);\n');
  put(spec, "import { expect, it } from 'vitest';\nimport { fee } from '../src/domain/probe.js';\nit('rounds half up', () => { expect(fee(45, 30)).toBe(14); });\n");
  try {
    exec(['--run', 'test:mutation', '--', '--mutate', rule]);
    exec(['tools/harness/survivors.mjs'], /TEST-001[\s\S]*domain\/probe\.ts:2:/);
  } finally {
    rmSync(join(dir, rule));
    rmSync(join(dir, spec));
  }
});

void test('a package without any unit test fails, however good the overall score is', () => {
  const rule = 'packages/__probe/src/domain/probe.ts';
  put(rule, "export const free = (kind: string) => kind === 'gift';\n");
  try {
    const scope = rule + ',packages/orders/src/domain/validatePrice.ts';
    exec(['--run', 'test:mutation', '--', '--mutate', scope]);
    exec(['tools/harness/survivors.mjs'], /TEST-002[^\n]*packages\/__probe\./);
  } finally {
    rmSync(join(dir, 'packages/__probe'), { recursive: true });
  }
});

void test('a weak test of a file constant fails also after a run in which nothing tested the file', () => {
  const rule = 'packages/orders/src/domain/probe.ts';
  put(rule, "const free: readonly string[] = ['staff', 'gift'];\nexport const fee = (cents: number, kind: string) => (free.includes(kind) ? 0 : cents);\n");
  try {
    // A second, tested file, because Stryker leaves early when it finds no test at all.
    const scope = ['--run', 'test:mutation', '--', '--mutate', rule + ',packages/orders/src/domain/validatePrice.ts'];
    spawnSync(process.execPath, scope, { cwd: dir, env: clean });
    put(spec, "import { expect, it } from 'vitest';\nimport { fee } from '../src/domain/probe.js';\nit('is free for a gift', () => { expect(fee(5, 'gift')).toBe(0); expect(fee(5, 'x')).toBe(5); });\n");
    spawnSync(process.execPath, scope, { cwd: dir, env: clean });
    exec(['tools/harness/survivors.mjs'], /TEST-001[\s\S]*domain\/probe\.ts:1:/);
  } finally {
    rmSync(join(dir, rule));
    rmSync(join(dir, spec), { force: true });
  }
});

void test('an untested result string is reported, the wording of an error is not', () => {
  const rule = 'packages/orders/src/domain/probe.ts';
  put(rule, [
    'export function kind(pct: number): string {',
    "  if (pct > 50) throw new RangeError('Too much');",
    "  return pct > 40 ? 'replay-only' : 'new';",
    '}',
    '',
  ].join('\n'));
  put(spec, [
    "import { expect, it } from 'vitest';",
    "import { kind } from '../src/domain/probe.js';",
    "it.each([[40, true], [41, false], [50, false]])('%i is new: %s', (pct, fresh) => { expect(kind(pct) === 'new').toBe(fresh); });",
    "it('rejects 51', () => { expect(() => kind(51)).toThrow(RangeError); });",
    '',
  ].join('\n'));
  try {
    exec(['--run', 'test:mutation', '--', '--mutate', rule]);
    exec(['tools/harness/survivors.mjs'], /TEST-001[^\n]*\n[^\n]*probe\.ts:3:21 StringLiteral[^\n]*\n\n?Add/);
  } finally {
    rmSync(join(dir, rule));
    rmSync(join(dir, spec));
  }
});

void test('Postgres regression check rejects an accidental cross-schema grant', () => {
  const sql = 'db/00-roles.sql';
  const original = raw(sql);
  try {
    put(sql, original + '\nGRANT USAGE ON SCHEMA billing TO orders_app;\n');
    exec(['tools/db/test.mjs'], /Foreign schema leaked USAGE/);
  } finally {
    put(sql, original);
  }
});

void test('a leaked table grant is detected even if schema USAGE is still revoked', () => {
  const sql = 'db/migrations/billing/001-invoices.sql';
  const original = raw(sql);
  try {
    put(sql, original + '\nGRANT SELECT ON billing.invoices TO orders_app;\n');
    exec(['tools/db/test.mjs'], /foreign SELECT even with schema USAGE/);
  } finally {
    put(sql, original);
  }
});

void test('TRUNCATE and column grants on the own ledger are rejected', () => {
  const sql = 'db/migrations/orders/001-orders.sql';
  const original = raw(sql);
  for (const [grant, reported] of [
    ['TRUNCATE', /orders_app has TRUNCATE on orders\.orders/],
    ['UPDATE (amount_cents)', /orders_app has UPDATE \(amount_cents\) on orders\.orders/],
  ]) {
    try {
      put(sql, original + '\nGRANT ' + grant + ' ON orders.orders TO orders_app;\n');
      exec(['tools/db/test.mjs'], reported);
    } finally {
      put(sql, original);
    }
  }
});
