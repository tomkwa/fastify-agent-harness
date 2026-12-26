import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { temporaryDatabase } from './cluster.mjs';

// A deliberately different domain result makes a second price calculation observable.
// The node:test worker is isolated. No production files or functions are rewritten.
void test('the order, invoice and HTTP response use the price returned by Orders domain', async () => {
  const pricing = new URL('../../packages/orders/dist/domain/discountedAmount.js', import.meta.url);
  const replacement = registerHooks({
    load(url, context, next) {
      if (url !== pricing.href) {
        return next(url, context);
      }
      return {
        format: 'module',
        shortCircuit: true,
        source: `
          export const calls = [];
          export function discountedAmount(original, discount) {
            calls.push([original, discount]);
            return 47;
          }
        `,
      };
    },
  });
  const [{ buildApi }, { calls }] = await Promise.all([
    import('../../apps/api/dist/app.js'),
    import(pricing.href),
  ]).finally(() => replacement.deregister());
  await temporaryDatabase(async ({ admin, urls }) => {
    const api = buildApi(urls);
    const orderId = 'single-price-owner';
    try {
      const preview = await api.inject({
        method: 'POST',
        url: '/orders/quote',
        payload: { amountCents: 101, discountPct: 40 },
      });
      assert.equal(preview.statusCode, 200);
      assert.deepEqual(preview.json(), { amountCents: 47 });
      assert.deepEqual(calls, [[101, 40]], 'Forward the single price returned by Orders.quote.');
      calls.length = 0;

      const reply = await api.inject({
        method: 'POST',
        url: '/orders',
        headers: { 'idempotency-key': randomUUID() },
        payload: { orderId, amountCents: 101, discountPct: 40 },
      });
      assert.equal(reply.statusCode, 200);
      assert.deepEqual(calls, [[101, 40]], 'Calculate the price once in the Orders domain.');
      // The test administrator can inspect both schemas. The app roles stay separate.
      const order = await admin.query('SELECT amount_cents FROM orders.orders WHERE id = $1', [orderId]);
      const invoice = await admin.query('SELECT amount_cents FROM billing.invoices WHERE order_id = $1', [
        orderId,
      ]);
      const actual = {
        order: order.rows[0]?.amount_cents,
        invoice: invoice.rows[0]?.amount_cents,
        http: reply.json().amountCents,
      };
      assert.deepEqual(
        actual,
        { order: 47, invoice: 47, http: 47 },
        'Forward the Orders price unchanged. Remove the second calculation at the differing destination.',
      );
    } finally {
      await api.close();
    }
  });
});
