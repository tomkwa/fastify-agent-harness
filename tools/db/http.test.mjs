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

async function persisted(urls, { orderId, amountCents }, invoiced = true) {
  const expected = [{ amount_cents: amountCents }];
  const order = await readOwn(urls.orders, 'SELECT amount_cents FROM orders.orders WHERE id = $1', orderId);
  const invoice = await readOwn(
    urls.billing,
    'SELECT amount_cents FROM billing.invoices WHERE order_id = $1',
    orderId,
  );
  assert.deepEqual(order, expected);
  assert.deepEqual(invoice, invoiced ? expected : []);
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
      const submit = (data) => post(data, 200, { ...data, status: 'invoiced' });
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
        ];
        for (const data of invalid) {
          await post(data, 400, { error: 'INVALID_ORDER' });
        }
        await post(sample, 415, { error: 'UNSUPPORTED_MEDIA_TYPE' }, 'application/xml');
        await post({ ...sample, orderId: 'x'.repeat(17 * 1024) }, 413, { error: 'PAYLOAD_TOO_LARGE' });
        assert.equal((await admin.query('SELECT count(*)::int AS n FROM probe.writes')).rows[0].n, 0);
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
  });
});
