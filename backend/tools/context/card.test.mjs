import assert from 'node:assert/strict';
import test from 'node:test';
import { contextText } from '../delivery/context.mjs';
import { report } from '../flow/report.ts';
import { checkCards, operationCard, scenarioIds, testSites, unmappedTitles } from './operation.mjs';

const route = {
  method: 'GET',
  path: '/plan',
  problems: [],
  steps: [
    { kind: 'route', at: 'apps/api/src/routes/sales/plan.route.ts:4' },
    { kind: 'port', label: 'Sales.plan', contract: 'packages/sales/src/contracts/Sales.ts:2' },
    { kind: 'call', label: 'planSale', target: 'packages/sales/src/operations/plan/execute.ts:3' },
  ],
};
const example = "await t.test('PLAN-01 summary', async () => {});";
const note = '`GET /plan`\n| PLAN-01 | Show the total. |\n';
const data = {
  routes: { 'sales.plan': { method: 'GET', path: '/plan', access: 'pure' } },
  modules: { sales: { schema: 'sales', dependsOn: [], exports: ['Sales'] } },
  read: () => note,
  sites: testSites(example),
};

void test('the first public contract selects a local map even without SQL or Graphify', () => {
  const card = operationCard({ ...route, graph: { state: 'missing', nativeCalls: [] } }, data);
  assert.equal(card.path, 'docs/features/sales.plan.md');
  assert.match(card.text, /planSale.*operations\/plan\/execute.ts:3/);
  assert.match(card.text, /http.test.mjs:1.*PLAN-01 summary/);
  assert.match(card.text, /Graphify missing/);
  assert.match(card.text, /sales.plan.*pure/);
  assert.equal(checkCards([route], data), 1);
});

void test('titles can change, IDs stay unique and resolve to literal test declarations', () => {
  const sites = testSites('\n' + example.replace('summary', 'a new title'));
  assert.match(operationCard(route, { ...data, sites }).text, /http.test.mjs:2.*a new title/);
  assert.throws(() => testSites(example + '\n' + example), /Duplicate test ID/);
  for (const nonTest of [
    '// ' + example,
    example.replace('t.test', 't.skip'),
    example.replace('t.test', 'comment.test'),
    example.replace('async () => {}', '{ skip: true }, async () => {}'),
    example.replace("'PLAN-01 summary'", 'title'),
    example.replace('PLAN-01', 'PLAN-02'),
  ]) {
    assert.throws(() => operationCard(route, { ...data, sites: testSites(nonTest) }), /Missing literal/);
  }
  const orphan = testSites(example + '\n' + example.replace('PLAN-01', 'PLAN-02'));
  assert.throws(() => checkCards([route], { ...data, sites: orphan }), /Missing map for test ID PLAN-02/);
});

void test('the HTTP run needs a card of every route, with rows and with IDs of its own', () => {
  const bill = { ...route, path: '/bill', steps: route.steps.map((s) => (s.kind === 'port' ? { ...s, label: 'Sales.bill' } : s)) };
  const cards = { 'docs/features/sales.plan.md': note, 'docs/features/sales.bill.md': '`GET /bill`\n| BILL-01 | Show the bill. |\n' };
  const both = (more) => scenarioIds([route, bill], {
    ...data,
    routes: { ...data.routes, 'sales.bill': { method: 'GET', path: '/bill', access: 'read' } },
    sites: testSites(example + '\n' + example.replace('PLAN-01', 'BILL-01')),
    read: (path) => ({ ...cards, ...more })[path] ?? assert.fail('Missing ' + path),
  });
  assert.deepEqual(both(), ['PLAN-01', 'BILL-01']);
  assert.throws(() => both({ 'docs/features/sales.bill.md': undefined }), /Missing docs\/features\/sales\.bill\.md/);
  assert.throws(() => both({ 'docs/features/sales.bill.md': '`GET /bill`\n' }), /Expected distinct scenario IDs/);
  assert.throws(() => both({ 'docs/features/sales.bill.md': note.replace('/plan', '/bill') }), /Scenario ID reused across maps: PLAN-01/);
});

void test('the Stop hook gets every title without a row, and every other card error still throws', () => {
  const orphans = testSites([example, example.replace('PLAN-01', 'PLAN-02'), example.replace('PLAN-01 summary', 'PLAN-03 total')].join('\n'));
  assert.deepEqual(unmappedTitles([route], { ...data, sites: orphans }), ['PLAN-02 summary', 'PLAN-03 total']);
  // check:cards names every missing ID, so an unexpected one is not hidden behind an expected one.
  assert.throws(() => checkCards([route], { ...data, sites: orphans }), /Missing map for test ID PLAN-02, PLAN-03\./);
  assert.deepEqual(unmappedTitles([route], data), []);
  assert.throws(() => unmappedTitles([{ ...route, problems: ['missing port'] }], { ...data, sites: orphans }), /Partial flow/);
  assert.throws(() => unmappedTitles([route], { ...data, sites: testSites('') }), /Missing literal/);
  assert.throws(() => unmappedTitles([], data), /No routes/);
});

void test('unresolved paths, invalid graphs and map drift stop context capture', () => {
  assert.throws(() => operationCard({ ...route, problems: ['missing port'] }, data), /Partial flow/);
  assert.throws(() => operationCard({ ...route, steps: [] }, data), /public entry port/);
  assert.throws(() => operationCard({ ...route, graph: { state: 'invalid' } }, data), /Invalid Graphify/);
  assert.throws(() => operationCard(route, { ...data, modules: {} }), /registered public contract/);
  assert.throws(() => operationCard(route, { ...data, read: () => note + note }), /distinct scenario IDs/);
  assert.throws(() => operationCard({ ...route, path: '/review' }, data), /routes\/public/);
  assert.throws(
    () => operationCard(route, { ...data, read: () => note.replace('GET', 'POST') }),
    /Document GET/,
  );
  assert.throws(() => checkCards([], data), /No routes/);
});

void test('Factory keeps the current TS trail for a stale index but refuses the wrong entry port', () => {
  const flow = { ...report('POST', '/orders'), graph: { state: 'stale', nativeCalls: [] } };
  const text = contextText(flow, 'orders', 'place', 'placeOrder', 'billing');
  assert.match(text, /ORD-02/);
  assert.match(text, /orders\/src\/operations\/place\/execute\.ts/);
  assert.match(text, /INSERT orders\.orders.*Billing\.issue.*INSERT billing\.invoices/s);
  assert.match(text, /createOrders @ apps\/api\/src\/app\.ts/);
  assert.match(text, /Graphify stale\. TypeScript trace only/);
  assert.throws(() => contextText(flow, 'billing', 'issue', 'issueInvoice'), /actual entry port/);
  assert.throws(() => contextText(flow, 'orders', 'place', 'placeOrder', 'orders'), /FACTORY-001/);
});
