import assert from 'node:assert/strict';
import test from 'node:test';
import { Client } from 'pg';
import { buildApi } from '../../apps/api/dist/app.js';
import { temporaryDatabase } from './cluster.mjs';

// Disposable cluster only. The probe observes committed INSERTs without granting
// the application logins access to the audit schema or the other module's data.
const audit = `
  CREATE SCHEMA probe;
  CREATE TABLE probe.writes (
    seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    login name NOT NULL, target text NOT NULL, id text NOT NULL, amount integer NOT NULL
  );
  CREATE FUNCTION probe.observe() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    BEGIN
      INSERT INTO probe.writes (login, target, id, amount)
      VALUES (session_user, TG_TABLE_SCHEMA || '.' || TG_TABLE_NAME,
              to_jsonb(NEW) ->> TG_ARGV[0], NEW.amount_cents);
      RETURN NEW;
    END;
    $$;
  REVOKE ALL ON FUNCTION probe.observe() FROM PUBLIC;
  CREATE TRIGGER observe AFTER INSERT ON orders.orders
    FOR EACH ROW EXECUTE FUNCTION probe.observe('id');
  CREATE TRIGGER observe AFTER INSERT ON billing.invoices
    FOR EACH ROW EXECUTE FUNCTION probe.observe('order_id');
`;

async function readOwn(url, sql, id) {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    return (await client.query(sql, [id])).rows;
  } finally {
    await client.end();
  }
}

const legacy = { orderId: 'legacy', amountCents: 35 };

async function seedLegacyOrder(admin, migration) {
  if (migration === 'migrations/orders/002-order-discount.sql') {
    const values = [legacy.orderId, legacy.amountCents];
    await admin.query('INSERT INTO orders.orders (id, amount_cents) VALUES ($1, $2)', values);
    await admin.query('INSERT INTO billing.invoices (order_id, amount_cents) VALUES ($1, $2)', values);
  }
}

async function persisted(urls, expected, invoiced = true) {
  const { orderId, amountCents, originalAmountCents = amountCents, discountPct = 0 } = expected;
  const order = await readOwn(
    urls.orders,
    'SELECT amount_cents, original_amount_cents, discount_pct FROM orders.orders WHERE id = $1',
    orderId,
  );
  const invoice = await readOwn(
    urls.billing,
    'SELECT amount_cents FROM billing.invoices WHERE order_id = $1',
    orderId,
  );
  assert.deepEqual(order, [
    { amount_cents: amountCents, original_amount_cents: originalAmountCents, discount_pct: discountPct },
  ]);
  assert.deepEqual(invoice, invoiced ? [{ amount_cents: amountCents }] : []);
}

async function writes(admin, { orderId, amountCents }, invoiced = true) {
  const { rows } = await admin.query(
    'SELECT login, target, id, amount FROM probe.writes WHERE id = $1 ORDER BY seq',
    [orderId],
  );
  const data = { id: orderId, amount: amountCents };
  const expected = [
    { login: 'orders_app', target: 'orders.orders', ...data },
    { login: 'billing_app', target: 'billing.invoices', ...data },
  ];
  assert.deepEqual(rows, invoiced ? expected : expected.slice(0, 1));
  return rows;
}

void test('Fastify POST /orders over TCP and both PostgreSQL logins', async (t) => {
  await temporaryDatabase(async ({ admin, urls }) => {
    await admin.query(audit);
    const api = buildApi(urls);
    try {
      const base = await api.listen({ host: '127.0.0.1', port: 0 });
      const post = async (data, status, expected, contentType = 'application/json') => {
        const response = await fetch(base + '/orders', {
          method: 'POST',
          headers: { 'content-type': contentType },
          body: typeof data === 'string' ? data : JSON.stringify(data),
          signal: AbortSignal.timeout(5000),
        });
        assert.equal(
          response.status,
          status,
          'Unexpected HTTP status for ' + JSON.stringify(data).slice(0, 100),
        );
        assert.match(response.headers.get('content-type'), /^application\/json/);
        assert.deepEqual(await response.json(), expected);
      };
      const submit = (data, amountCents = data.amountCents) =>
        post(data, 200, { orderId: data.orderId, amountCents, status: 'invoiced' });
      const checkWrites = async (expected, invoiced = true) => {
        await persisted(urls, expected, invoiced);
        await writes(admin, expected, invoiced);
      };
      const sample = { orderId: 'http-001', amountCents: 12_990 };

      await t.test('rejects malformed or coerced input before either write', async () => {
        const invalid = [
          '{',
          null,
          [],
          {},
          { orderId: 'no-amount' },
          { amountCents: 1 },
          { ...sample, status: 'invoiced' },
          ...['', ' \t\n', 'bad\0id', 'x'.repeat(129), 10, null].map((orderId) => ({ ...sample, orderId })),
          ...['1', true, null, 0, -1, 0.5, 2_147_483_648, 2 ** 53].map((amountCents) => ({
            ...sample,
            amountCents,
          })),
          ...['0', '10', true, false, null, [], {}, -1, 0.5, 51, 2 ** 53].map((discountPct) => ({
            ...sample,
            discountPct,
          })),
        ];
        for (const data of invalid) {
          await post(data, 400, { error: 'INVALID_ORDER' });
        }
        await post(sample, 415, { error: 'UNSUPPORTED_MEDIA_TYPE' }, 'application/xml');
        await post({ ...sample, orderId: 'x'.repeat(17 * 1024) }, 413, { error: 'PAYLOAD_TOO_LARGE' });
        assert.equal((await admin.query('SELECT count(*)::int AS n FROM probe.writes')).rows[0].n, 0);
      });

      await t.test('backfills legacy orders and accepts a replay at zero discount', async () => {
        await persisted(urls, legacy);
        await submit(legacy);
        await persisted(urls, legacy);
        await submit({ ...legacy, discountPct: 0 });
        await persisted(urls, legacy);
        await post({ ...legacy, discountPct: 1 }, 409, { error: 'ORDER_CONFLICT' });
        await persisted(urls, legacy);
        assert.deepEqual((await admin.query('SELECT id FROM probe.writes')).rows, []);
      });

      for (const [amountCents, discountPct, due] of [
        // Opposite parities distinguish half-up from half-even at either discount cap.
        [2, 25, 2],
        [6, 25, 5],
        [101, 50, 51],
        [1, 50, 1],
        [102, 49, 52],
        [2_147_483_647, 50, 1_073_741_824],
      ]) {
        await t.test(`invoices ${amountCents} cents at ${discountPct}% off for ${due}`, async () => {
          const orderId = 'round-' + amountCents;
          await submit({ orderId, amountCents, discountPct }, due);
          const expected = { orderId, amountCents: due, originalAmountCents: amountCents, discountPct };
          await checkWrites(expected);
        });
      }

      await t.test('treats omitted and zero discounts as the same request', async () => {
        const input = { orderId: 'zero', amountCents: 90 };
        await submit(input);
        await submit({ ...input, discountPct: 0 });
        await checkWrites(input);
      });

      await t.test('rejects different inputs even when they round to the same total', async () => {
        const input = { orderId: 'round-race', amountCents: 101, discountPct: 50 };
        const expected = { ...input, originalAmountCents: 101, amountCents: 51 };
        await Promise.all([submit(input, 51), submit(input, 51)]);
        await checkWrites(expected);
        await post({ ...input, amountCents: 102 }, 409, { error: 'ORDER_CONFLICT' });
        await checkWrites(expected);
        const small = { orderId: 'round-discount', amountCents: 1, discountPct: 50 };
        await submit(small);
        await checkWrites(small);
        await post({ ...small, discountPct: 49 }, 409, { error: 'ORDER_CONFLICT' });
        await checkWrites(small);
      });

      await t.test('discount retries require the original inputs after a failed invoice', async () => {
        const input = { orderId: 'discount-retry', amountCents: 100, discountPct: 10 };
        const expected = { ...input, originalAmountCents: 100, amountCents: 90 };
        await admin.query('REVOKE INSERT ON orders.orders FROM orders_app');
        try {
          await post(input, 500, { error: 'INTERNAL_ERROR' });
          const id = input.orderId;
          assert.deepEqual(await readOwn(urls.orders, 'SELECT id FROM orders.orders WHERE id = $1', id), []);
          assert.deepEqual(
            await readOwn(urls.billing, 'SELECT order_id FROM billing.invoices WHERE order_id = $1', id),
            [],
          );
          assert.deepEqual((await admin.query('SELECT id FROM probe.writes WHERE id = $1', [id])).rows, []);
        } finally {
          await admin.query('GRANT INSERT ON orders.orders TO orders_app');
        }
        await admin.query('REVOKE INSERT ON billing.invoices FROM billing_app');
        try {
          await post(input, 500, { error: 'INTERNAL_ERROR' });
          await checkWrites(expected, false);
        } finally {
          await admin.query('GRANT INSERT ON billing.invoices TO billing_app');
        }
        await post({ ...input, amountCents: 90, discountPct: 0 }, 409, { error: 'ORDER_CONFLICT' });
        await checkWrites(expected, false);
        await submit(input, 90);
        await checkWrites(expected);
      });

      await t.test('inserts the order before its invoice under separate logins', async (s) => {
        await submit(sample);
        const events = await writes(admin, sample);
        await persisted(urls, sample);
        s.diagnostic('POST /orders 200 — ' + JSON.stringify(events));
      });

      await t.test(
        'concurrent submissions and a repeat produce exactly one order and one invoice',
        async () => {
          const input = { orderId: 'http-race', amountCents: 1 };
          await Promise.all([submit(input), submit(input)]);
          await submit(input);
          await writes(admin, input);
          await persisted(urls, input);
        },
      );

      await t.test('rejects a changed amount for the same order without overwriting data', async () => {
        const input = { orderId: 'http-reuse', amountCents: 10 };
        await submit(input);
        await post({ ...input, amountCents: 99 }, 409, { error: 'ORDER_CONFLICT' });
        await persisted(urls, input);
        await writes(admin, input);
      });

      await t.test('rejects inconsistent billing data on retry', async () => {
        const input = { orderId: 'http-conflict', amountCents: 99 };
        await submit(input);
        await admin.query('UPDATE billing.invoices SET amount_cents = 1 WHERE order_id = $1', [
          input.orderId,
        ]);
        await post(input, 409, { error: 'ORDER_CONFLICT' });
        await writes(admin, input);
        assert.deepEqual(
          await readOwn(
            urls.billing,
            'SELECT amount_cents FROM billing.invoices WHERE order_id = $1',
            input.orderId,
          ),
          [{ amount_cents: 1 }],
        );
      });

      await t.test('a denied order INSERT prevents both writes', async () => {
        const input = { orderId: 'http-denied', amountCents: 15 };
        await admin.query('REVOKE INSERT ON orders.orders FROM orders_app');
        try {
          await post(input, 500, { error: 'INTERNAL_ERROR' });
          const events = await admin.query('SELECT id FROM probe.writes WHERE id = $1', [input.orderId]);
          assert.deepEqual(events.rows, []);
        } finally {
          await admin.query('GRANT INSERT ON orders.orders TO orders_app');
        }
        await submit(input);
        await writes(admin, input);
      });

      await t.test(
        'a denied billing INSERT yields a safe 500 and a retry fills only the missing invoice',
        async () => {
          const input = { orderId: 'http-retry', amountCents: 2_147_483_647 };
          await admin.query('REVOKE INSERT ON billing.invoices FROM billing_app');
          try {
            await post(input, 500, { error: 'INTERNAL_ERROR' });
            await writes(admin, input, false);
            await persisted(urls, input, false);
          } finally {
            await admin.query('GRANT INSERT ON billing.invoices TO billing_app');
          }
          await submit(input);
          await writes(admin, input);
          await persisted(urls, input);
        },
      );
    } finally {
      await api.close();
    }
  }, { beforeMigration: seedLegacyOrder });
});
