// A database of the old template, with its data, gets the documents. The steps are in docs/database.md.
import assert from 'node:assert/strict';
import { randomUUID as uuid } from 'node:crypto';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { buildApi } from '../../apps/api/dist/app.js';
import { temporaryDatabase } from './cluster.mjs';

const old = `
  INSERT INTO orders.orders (id, amount_cents, original_amount_cents, discount_pct)
    SELECT 'billed-' || i, 90, 100, 10 FROM generate_series(1, 30) AS i UNION ALL VALUES ('not billed', 50, 50, 0);
  INSERT INTO billing.invoices (order_id, amount_cents) SELECT id, amount_cents FROM orders.orders WHERE id <> 'not billed'`;

void test('an old database keeps its orders and invoices, and only the missing invoice is issued', async () => {
  let before;
  const seed = async (admin, name) => {
    if (name === '01-documents.sql') {
      await admin.query(old);
      before = (await admin.query('SELECT * FROM billing.invoices ORDER BY order_id')).rows;
    }
  };
  await temporaryDatabase(async ({ admin, urls }) => {
    // Two servers start at once and both look for what is left.
    const servers = [buildApi(urls), buildApi(urls)];
    const open = async (id) => (await servers[0].inject('/orders/' + encodeURIComponent(id))).json();
    const ids = ['not billed', ...before.map((invoice) => invoice.order_id)];
    for (let i = 0; i < 500 && (await Promise.all(ids.map(open))).some(({ invoice }) => invoice !== 'issued'); i++) {
      await sleep(20);
    }
    assert.deepEqual(await Promise.all(ids.map(open)), ids.map((orderId, i) =>
      ({ orderId, amountCents: i ? 90 : 50, note: '', invoice: 'issued', version: '1.0' })));
    const { rows } = await admin.query('SELECT order_id, amount_cents FROM billing.invoices ORDER BY order_id');
    assert.deepEqual(rows, [...before, { order_id: 'not billed', amount_cents: 50 }]);

    const save = (method, url, headers, payload) => servers[0].inject({ method, url, headers: { 'idempotency-key': uuid(), ...headers }, payload });
    const note = await save('PUT', '/orders/billed-1/note', { 'if-match': '"1.0"' }, { note: 'Old' });
    assert.deepEqual([note.statusCode, note.json().version], [200, '2.0']);
    // A till that did not hear the answer before the update sends its order again, now with a number.
    const again = await save('POST', '/orders', {}, { orderId: 'billed-1', amountCents: 100, discountPct: 10 });
    assert.deepEqual([again.statusCode, again.json().note], [200, 'Old']);
    await Promise.all(servers.map((server) => server.close()));
  }, { beforeMigration: seed });
});
