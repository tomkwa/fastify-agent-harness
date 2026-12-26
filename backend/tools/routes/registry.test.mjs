import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { checkGenerated, discover, render } from './registry.mjs';
import { observed, compare, verifyProjection } from './verify.mjs';

const fastify = createRequire(new URL('../../apps/api/package.json', import.meta.url))('fastify');
const routes = [{ id: 'orders.place', key: 'POST /orders', operation: 'place', owner: 'orders', contract: 'Orders' }];
const policy = JSON.parse(readFileSync('tools/routes/public.json', 'utf8'));
const approved = { 'orders.place': policy['orders.place'] };
const flows = [{ path: '/orders', method: 'POST', problems: [], steps: [
  ...approved['orders.place'].ports.map((label) => ({ kind: 'port', label })),
  ...approved['orders.place'].writes.map((label) => ({ kind: 'sql', label })),
] }];
const ok = () => ({ ok: true });

void test('generator refuses drift, nonliteral paths, duplicates and unknown owners without evaluating code', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'dune-reg-'));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  const dir = join(root, 'apps/api/src/routes/orders');
  mkdirSync(dir, { recursive: true });
  mkdirSync(join(root, 'tools/architecture'), { recursive: true });
  writeFileSync(join(root,'tools/architecture/modules.json'), readFileSync('tools/architecture/modules.json'));
  const put = (op, symbol, path) => writeFileSync(join(dir, op + '.route.ts'),
    'throw new Error("never evaluate this"); export function registerOrders' + symbol +
    '(api, orders){api.post(' + path + ', {}, async (r) => orders.' + op + '(r.body))}');
  put('place', 'Place', "'/orders'");
  const base = discover(root);
  assert.throws(() => checkGenerated(base, root), /Stale/);
  writeFileSync(join(dir, '../../routes.generated.ts'),render(base));
  checkGenerated(base,root);
  put('next','Next','dynamic');
  assert.throws(() => discover(root), /literal/);
  put('next','Next',"'/orders'");
  assert.throws(() => discover(root), /Duplicate/);
  put('next','Next',"'/next'");
  assert.throws(() => checkGenerated(discover(root), root),/Stale/);
  mkdirSync(join(dir, '../unregistered'));
  assert.throws(() => discover(root), /registered module/);
});

const check = (s) => verifyProjection('const service = { preview: ' + s + ' }', 'preview','preview');
void test('a pure projection accepts one input and rejects injected IO, aliases and hidden work', () => {
  check('(input) => compute(input)');
  for (const bad of ['(input) => compute(input, save)', '(input) => {save(input); return compute(input)}',
    '(input) => compute(save(input))', '(input) => other.issue(input)', 'run']) {
    assert.throws(() => check(bad), /pure/);
  }
});

for (const [name, add] of [
  ['plugin', (app) => app.register(async (scope) => { scope.get('/status', ok); })],
  ['api.route', (app) => app.route({ method: 'GET', url: '/status', handler: ok })],
  ['prefix', (app) => app.register(async (scope) => { scope.get('/status', ok); }, { prefix: '/v1' })],
  ['explicit HEAD', (app) => app.head('/orders', ok)],
]) {
  void test('catches an extra Fastify registration via ' + name, async () => {
    const actual = await observed(() => {
      const app = fastify({ exposeHeadRoutes: false });
      app.post('/orders',ok);
      add(app);
      return app;
    });
    assert.equal(actual.length,2);
    assert.throws(() => compare(routes,approved,flows,actual), /Fastify registered/);
  });
}
void test('a route that saves needs an example for the common accidents', () => {
  const run = (change, key = 'POST /orders') => {
    const [method, path] = key.split(' ');
    const rule = { ...approved['orders.place'], method, path, ...change };
    compare([{ ...routes[0], key }], { 'orders.place': rule }, [{ ...flows[0], method, path }], [key]);
  };
  const { bodies } = approved['orders.place'].example;
  const document = "INSERT INTO orders.orders (id) VALUES ('$new')";
  run({});
  run({ example: { bodies, document } }, 'PUT /orders/:orderId');
  run({ example: { document } }, 'DELETE /orders/:orderId');
  for (const [example, key] of [
    [undefined], [{}], [{ bodies: [bodies[0]] }], [{ bodies: [bodies[0], bodies[0]] }], [{ bodies, document }],
    [{ bodies }, 'POST /orders/:orderId/notes'], [{ bodies }, 'PUT /settings'], [{ bodies, document }, 'GET /orders/:orderId'],
    [{ bodies, document }, 'DELETE /orders/:orderId'],
  ]) {
    assert.throws(() => run({ example }, key), /common accidents/);
  }
});

void test('detects an absent route, incomplete TS or matching drift on both sides', () => {
  compare(routes,approved,flows,['POST /orders']);
  assert.throws(() => compare(routes,approved,flows,[]), /Fastify registered/);
  assert.throws(() => compare(routes,approved,[],['POST /orders']), /Compiler API/);
  assert.throws(() => compare([{ ...routes[0], key: 'POST /new' }],approved,
    [{ ...flows[0], path: '/new' }],['POST /new']), /approved path/);
});
