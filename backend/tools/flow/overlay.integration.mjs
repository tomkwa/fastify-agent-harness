import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import test from 'node:test';
import { currentGraph, root } from '../graph/snapshot.ts';

const executable = join(root, 'node_modules/.cache/graphify-venv/bin/graphify');
const route = 'POST /orders';
const start = [route, 'TS Orders.place', 'TS placeOrder', 'TS create', 'TS create orders.orders'];
for (const path of [
  [...start, 'TS insertOrder', 'INSERT orders.orders'],
  [...start, 'TS later issueInvoice', 'TS Billing.issue', 'TS issueInvoice', 'TS record', 'TS create billing.invoices',
    'TS insertInvoice', 'INSERT billing.invoices'],
]) {
  const sql = path.at(-1);
  void test('native Graphify follows the typed route to ' + sql, () => {
    const graph = currentGraph();
    assert.ok('data' in graph, 'Run pnpm graph:setup');
    const edges = graph.data.edges.filter((e) => e.relation === 'flow_step');
    assert.ok(edges.length > 0);
    assert.ok(edges.every((e) => e._origin === 'ts-compiler' && e.confidence === 'INFERRED'));
    const result = spawnSync(executable, ['path', route, sql, '--directed', '--graph', graph.path], {
      encoding: 'utf8',
      timeout: 15_000,
      env: { PATH: process.env.PATH, PYTHONUTF8: '1' },
    });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    // Graphify may exit successfully even if there is no directed path.
    assert.ok(result.stdout.includes(path.join(' --flow_step [INFERRED]--> ')), result.stdout);
  });
}
