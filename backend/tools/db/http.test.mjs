import assert from 'node:assert/strict';
import { randomUUID as uuid } from 'node:crypto';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import pg, { Client } from 'pg';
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

// The answer of every order route.
const shown = ({ orderId, amountCents }, more) => ({ orderId, amountCents, note: '', invoice: 'issued', version: '1.0', ...more });
const at = (orderId) => '/orders/' + encodeURIComponent(orderId);
const never = 3_600_000;

void test('Fastify POST /orders over TCP and both PostgreSQL logins', async (t) => {
  await temporaryDatabase(async ({ admin, urls }) => {
    await admin.query(audit);
    // After its start this server finishes no effect that a test leaves behind.
    const api = buildApi(urls, never);
    try {
      const base = await api.listen({ host: '127.0.0.1', port: 0 });
      // Without an expected status or body the caller checks the result.
      const send = async (method, path, headers, data, status, expected) => {
        const response = await fetch(base + path, {
          method,
          headers: data === undefined ? headers : { 'content-type': 'application/json', ...headers },
          body: data === undefined || typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data),
          signal: AbortSignal.timeout(5000),
        });
        if (status) {
          assert.equal(response.status, status, 'Unexpected HTTP status for ' + String(JSON.stringify(data)).slice(0, 100));
        }
        assert.match(response.headers.get('content-type'), /^application\/json/);
        const body = await response.json();
        if (expected) {
          assert.deepEqual(body, expected);
        }
        return body;
      };
      const post = (data, status, expected, headers) =>
        send('POST', '/orders', { 'idempotency-key': uuid(), ...headers }, data, status, expected);
      const submit = (data, amountCents = data.amountCents, more = {}) =>
        post(data, 200, shown({ orderId: data.orderId, amountCents }, more));
      const view = (order, more) => send('GET', at(order.orderId), {}, undefined, 200, shown(order, more));
      const note = (orderId, text, { version, saveId = uuid() }, status, expected) =>
        send('PUT', at(orderId) + '/note', { 'idempotency-key': saveId, 'if-match': `"${version}"` }, { note: text }, status, expected);
      // Another server finishes what is due. No client repeats anything.
      const background = async (orderId, status) => {
        const effect = ['orders/' + orderId];
        const worker = buildApi(urls, 20);
        try {
          await admin.query('UPDATE orders.effects SET due_at = now() WHERE document = $1', effect);
          for (let i = 0; i < 500; i++) {
            const { rows } = await admin.query('SELECT status FROM orders.effects WHERE document = $1', effect);
            if (rows[0].status === status) {
              return;
            }
            await delay(20);
          }
          assert.fail('The background did not reach ' + status);
        } finally {
          await worker.close();
        }
      };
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
          // Raw tokens: JSON.stringify would round these before the request is sent.
          '{"orderId":"frac","amountCents":2147483647.0000001}',
          '{"orderId":"discount","amountCents":101,"discountPct":50.000000000000001}',
          '{"orderId":"tiny","amountCents":101,"discountPct":1e-500}',
          '\uFEFF{"orderId":"bom-tiny","amountCents":101,"discountPct":1E-500}',
          String.raw`{"orderId":"escaped","amount\u0043ents":1.0000000000000000001}`,
          // One byte per letter, as an old till sends it. Decoding with U+FFFD would merge ZAM-ó and ZAM-é.
          Buffer.from('{"orderId":"ZAM-ó","amountCents":1000}', 'latin1'),
        ];
        for (const data of invalid) {
          await post(data, 400, { error: 'INVALID_ORDER' });
        }
        await post(sample, 415, { error: 'UNSUPPORTED_MEDIA_TYPE' }, { 'content-type': 'application/xml' });
        await post({ ...sample, orderId: 'x'.repeat(17 * 1024) }, 413, { error: 'PAYLOAD_TOO_LARGE' });
        for (const number of ['', '1', 'urn:uuid:' + uuid(), uuid() + ', ' + uuid()]) {
          await post(sample, 400, { error: 'INVALID_ORDER' }, { 'idempotency-key': number });
        }
        await send('POST', '/orders', {}, sample, 400, { error: 'INVALID_ORDER' });
        assert.equal((await admin.query('SELECT count(*)::int AS n FROM probe.writes')).rows[0].n, 0);
      });

      await t.test('backfills legacy orders and accepts a replay at zero discount', async () => {
        await persisted(urls, legacy);
        // The migration cannot see the invoices of Billing, so it plans each of them again. The server finishes them as
        // soon as it starts, and Billing accepts its own.
        for (let i = 0; i < 500 && (await send('GET', at(legacy.orderId), {})).invoice !== 'issued'; i++) {
          await delay(10);
        }
        await submit(legacy);
        await persisted(urls, legacy);
        await submit({ ...legacy, discountPct: 0 });
        await persisted(urls, legacy);
        await post({ ...legacy, discountPct: 1 }, 409, { error: 'ORDER_CONFLICT' });
        await persisted(urls, legacy);
        assert.deepEqual((await admin.query('SELECT id FROM probe.writes')).rows, []);
      });

      await t.test('accepts the exact-integer spellings that the quote accepts', async () => {
        const order = { orderId: 'spelled', amountCents: 32, originalAmountCents: 45, discountPct: 30 };
        await post('{"orderId":"spelled","amountCents":4.50e1,"discountPct":30.00}', 200, shown(order));
        await post('{"orderId":"spelled","amountCents":45,"discountPct":3e1}', 200, shown(order));
        // Fastify's JSON parser drops a leading byte-order mark; the raw-number check must too.
        await post('\uFEFF{"orderId":"spelled","amountCents":45,"discountPct":3E1}', 200, shown(order));
        await checkWrites(order);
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

      await t.test('ORD-01 rejects different inputs even when they round to the same total', async () => {
        const input = { orderId: 'round-race', amountCents: 101, discountPct: 50 };
        const expected = { ...input, originalAmountCents: 101, amountCents: 51 };
        const number = { 'idempotency-key': uuid() };
        const twice = await Promise.all([post(input, 200, undefined, number), post(input, 200, undefined, number)]);
        // The second copy may answer while the first one is still issuing the invoice.
        assert.ok(twice.some(({ invoice }) => invoice === 'issued'));
        assert.deepEqual(twice.map(({ amountCents }) => amountCents), [51, 51]);
        await checkWrites(expected);
        await post(input, 200, shown(expected), number);
        await post({ ...input, amountCents: 102 }, 409, { error: 'SAVE_ID_REUSED' }, number);
        await post({ ...input, amountCents: 102 }, 409, { error: 'ORDER_CONFLICT' });
        await checkWrites(expected);
        await admin.query('DELETE FROM orders.orders WHERE id = $1', [input.orderId]);
        await post(input, 410, { error: 'GONE' }, number);
        const small = { orderId: 'round-discount', amountCents: 1, discountPct: 50 };
        await submit(small);
        await checkWrites(small);
        await post({ ...small, discountPct: 49 }, 409, { error: 'ORDER_CONFLICT' });
        await checkWrites(small);
      });

      await t.test('ORD-02 a failed invoice does not lose the order and is finished without the client', async () => {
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
          await submit(input, 90, { invoice: 'waiting' });
          await checkWrites(expected, false);
        } finally {
          await admin.query('GRANT INSERT ON billing.invoices TO billing_app');
        }
        await post({ ...input, amountCents: 90, discountPct: 0 }, 409, { error: 'ORDER_CONFLICT' });
        await submit(input, 90, { invoice: 'waiting' });
        await checkWrites(expected, false);
        await background(input.orderId, 'done');
        await checkWrites(expected);
        await view(expected);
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
          await Promise.all([post(input, 200), post(input, 200)]);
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

      await t.test('ORD-03 never overwrites a different invoice and asks for a human', async (s) => {
        const input = { orderId: 'http-conflict', amountCents: 99 };
        const effect = ['orders/' + input.orderId];
        const invoice = () => readOwn(urls.billing, 'SELECT amount_cents FROM billing.invoices WHERE order_id = $1', input.orderId);
        await admin.query('INSERT INTO billing.invoices VALUES ($1, 1)', [input.orderId]);
        await submit(input, 99, { invoice: 'waiting' });
        await admin.query('UPDATE orders.effects SET attempts = 7 WHERE document = $1', effect);
        const log = s.mock.method(process.stderr, 'write', () => true);
        await background(input.orderId, 'stuck');
        log.mock.restore();
        const lines = log.mock.calls.map((call) => String(call.arguments[0])).filter((line) => line.startsWith('ERROR'));
        assert.equal(lines.length, 1);
        assert.match(lines[0], /^ERROR orders\.effects \S{36} issueInvoice is stuck and needs a human\. .*different total\n$/);
        await view(input, { invoice: 'stuck' });
        assert.deepEqual(await invoice(), [{ amount_cents: 1 }]);

        await admin.query('UPDATE billing.invoices SET amount_cents = 99 WHERE order_id = $1', [input.orderId]);
        await admin.query("UPDATE orders.effects SET status = 'waiting', attempts = 0 WHERE document = $1", effect);
        await background(input.orderId, 'done');
        await view(input);
        assert.deepEqual(await invoice(), [{ amount_cents: 99 }]);
      });

      await t.test('closing the server lets it finish the invoice it has started', async () => {
        const input = { orderId: 'http-closing', amountCents: 5 };
        await admin.query('REVOKE INSERT ON billing.invoices FROM billing_app');
        await submit(input, 5, { invoice: 'waiting' });
        await admin.query('GRANT INSERT ON billing.invoices TO billing_app');
        // The last attempt, so a failure caused by closing would call a human.
        await admin.query("UPDATE orders.effects SET attempts = 7, due_at = now() WHERE document = 'orders/http-closing'");
        const effect = async () =>
          (await admin.query("SELECT status, attempts FROM orders.effects WHERE document = 'orders/http-closing'")).rows[0];
        await admin.query('BEGIN; LOCK TABLE billing.invoices IN EXCLUSIVE MODE');
        const closing = buildApi(urls, 20);
        while ((await effect()).attempts < 8) {
          await delay(10);
        }
        const closed = closing.close();
        await delay(50);
        await admin.query('COMMIT');
        await closed;
        assert.deepEqual(await effect(), { status: 'done', attempts: 8 });
        await checkWrites(input);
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
        'a denied billing INSERT keeps the order and the background fills only the missing invoice',
        async () => {
          const input = { orderId: 'http-retry', amountCents: 2_147_483_647 };
          await admin.query('REVOKE INSERT ON billing.invoices FROM billing_app');
          try {
            await submit(input, input.amountCents, { invoice: 'waiting' });
            await writes(admin, input, false);
            await persisted(urls, input, false);
          } finally {
            await admin.query('GRANT INSERT ON billing.invoices TO billing_app');
          }
          await background(input.orderId, 'done');
          await writes(admin, input);
          await persisted(urls, input);
        },
      );

      await t.test('a connection lost in use fails only its own work and the API keeps working', async (s) => {
        const input = { orderId: 'http-lost', amountCents: 20 };
        const { connect } = pg.Pool.prototype;
        const number = { 'idempotency-key': uuid() };
        for (const [login, status, expected] of [
          ['orders_app', 500, { error: 'INTERNAL_ERROR' }],
          ['billing_app', 200, shown(input, { invoice: 'waiting' })],
        ]) {
          const cut = s.mock.method(pg.Pool.prototype, 'connect', async function cutOnce() {
            const client = await connect.call(this);
            if (client.user === login) {
              cut.mock.restore();
              // Not events.once. It would listen for the error itself and hide a missing listener.
              const ended = new Promise((resolve) => {
                client.once('end', resolve);
              });
              await admin.query('SELECT pg_terminate_backend($1)', [client.processID]);
              await Promise.race([ended, delay(1000)]);
            }
            return client;
          });
          await post(input, status, expected, number);
        }
        await background(input.orderId, 'done');
        await post(input, 200, shown(input), number);
        await checkWrites(input);
      });

      await t.test('OPN-01 shows the order that was placed, whatever characters its id has', async () => {
        for (const orderId of ['a/b c?d#e%20', '..%2F', '\u{1F600}'.repeat(128), 'ZAM-ó']) {
          await submit({ orderId, amountCents: 101, discountPct: 50 }, 51);
          await view({ orderId, amountCents: 51 });
        }
      });

      await t.test('OPN-02 refuses an order that does not exist and an id that cannot exist', async () => {
        await send('GET', at('nobody'), {}, undefined, 404, { error: 'NOT_FOUND' });
        for (const path of ['/orders/%00', '/orders/%20', at('x'.repeat(129))]) {
          await send('GET', path, {}, undefined, 400, { error: 'INVALID_ORDER' });
        }
      });

      await t.test('NTE-01 saves a note, clears it and moves the version each time', async () => {
        const order = { orderId: 'note', amountCents: 10 };
        await submit(order);
        const text = 'Dzwonić po 16 \u{1F600}';
        const first = await note(order.orderId, text, { version: '1.0' }, 200, shown(order, { note: text, version: '2.0' }));
        await view(order, { note: text, version: '2.0' });
        await note(order.orderId, text, first, 200, first);
        await note(order.orderId, '', first, 200, shown(order, { version: '3.0' }));
        await persisted(urls, order);
        await writes(admin, order);
      });

      await t.test('NTE-02 refuses a note from an old screen and keeps the newer one', async () => {
        const order = { orderId: 'note-old', amountCents: 10 };
        const seen = await submit(order);
        const both = await Promise.all(['Ala', 'Bob'].map((text) => note(order.orderId, text, seen)));
        const [saved, refused] = both[0].error ? both.reverse() : both;
        assert.deepEqual(refused, { error: 'CHANGED' });
        await view(order, { note: saved.note, version: '2.0' });
        await note(order.orderId, 'Later', seen, 412, { error: 'CHANGED' });
        await admin.query("UPDATE orders.orders SET note = 'Import' WHERE id = $1", [order.orderId]);
        await note(order.orderId, 'Over the import', saved, 412, { error: 'CHANGED' });
        await view(order, { note: 'Import', version: '3.0' });
      });

      await t.test('NTE-03 a repeated note is written once and its number fits nothing else', async () => {
        const order = { orderId: 'note-twice', amountCents: 10 };
        const one = { ...(await submit(order)), saveId: uuid() };
        const saved = shown(order, { note: 'Once', version: '2.0' });
        await Promise.all(Array.from({ length: 10 }, () => note(order.orderId, 'Once', one, 200, saved)));
        await note(order.orderId, 'Other', one, 409, { error: 'SAVE_ID_REUSED' });
        await note(order.orderId, 'Once', { ...one, version: '2.0' }, 409, { error: 'SAVE_ID_REUSED' });
        const newer = shown(order, { note: 'Newer', version: '3.0' });
        await note(order.orderId, 'Newer', saved, 200, newer);
        await note(order.orderId, 'Once', one, 200, newer);
        // No route removes an order. A person who cleans the database does.
        await admin.query('DELETE FROM orders.orders WHERE id = $1', [order.orderId]);
        await note(order.orderId, 'Once', one, 410, { error: 'GONE' });
        await note(order.orderId, 'Once', { ...one, saveId: uuid() }, 404, { error: 'NOT_FOUND' });
      });

      await t.test('NTE-04 refuses a malformed note, a missing header and an order that does not exist', async () => {
        const order = { orderId: 'note-bad', amountCents: 10 };
        const invalid = { error: 'INVALID_NOTE' };
        await submit(order);
        for (const text of [undefined, null, 1, 'bad\0note', 'x'.repeat(501)]) {
          await note(order.orderId, text, { version: '1.0' }, 400, invalid);
        }
        const path = at(order.orderId) + '/note';
        const headers = { 'idempotency-key': uuid(), 'if-match': '"1.0"' };
        await send('PUT', path, headers, { note: 'x', extra: true }, 400, invalid);
        await send('PUT', path, { 'idempotency-key': uuid() }, { note: 'x' }, 400, invalid);
        await send('PUT', path, { 'if-match': '"1.0"' }, { note: 'x' }, 400, invalid);
        for (const version of ['1.0', '"1"', 'W/"1.0"', '*', '"1.0", "2.0"', '"x.y"']) {
          await send('PUT', path, { ...headers, 'if-match': version }, { note: 'x' }, 400, invalid);
        }
        await note('nobody', 'x', { version: '1.0' }, 404, { error: 'NOT_FOUND' });
        await view(order);
        const longest = '\u{1F600}'.repeat(500);
        await note(order.orderId, longest, { version: '1.0' }, 200, shown(order, { note: longest, version: '2.0' }));
      });

      await t.test('the API does not start with a route that forgot how to save', async () => {
        const broken = buildApi(urls, never);
        try {
          assert.throws(() => broken.post('/refunds', async () => ({})), /POST \/refunds writes without createHeaders/);
        } finally {
          await broken.close();
        }
      });

      // Observe all rows, including writes under a newly generated ID. The test
      // administrator uses a dedicated Client, independent from the two app pools.
      const state = async () => ({
        orders: (await admin.query('SELECT * FROM orders.orders ORDER BY id')).rows,
        invoices: (await admin.query('SELECT * FROM billing.invoices ORDER BY order_id')).rows,
        events: (await admin.query('SELECT * FROM probe.writes ORDER BY seq')).rows,
        saves: (await admin.query('SELECT id FROM orders.saves ORDER BY id')).rows,
      });
      const preview = async (input, status, expected, type = 'application/json') => {
        const response = await fetch(base + '/orders/quote', {
          method: 'POST',
          headers: { 'content-type': type },
          body: typeof input === 'string' ? input : JSON.stringify(input),
          signal: AbortSignal.timeout(5000),
        });
        assert.equal(response.status, status);
        assert.match(response.headers.get('content-type'), /^application\/json/);
        assert.deepEqual(await response.json(), expected);
      };
      const tie = { amountCents: 101, discountPct: 50 };

      await t.test('QTE-01 previews the same price without writes', async (s) => {
        const before = await state();
        const connect = s.mock.method(pg.Pool.prototype, 'connect');
        await Promise.all([preview(tie, 200, { amountCents: 51 }), preview(tie, 200, { amountCents: 51 })]);
        assert.deepEqual(await state(), before, 'A successful preview changed persisted data');
        assert.equal(connect.mock.callCount(), 0, 'A preview acquired a database connection');
        const purchase = { ...tie, orderId: 'after-preview' };
        await submit(purchase, 51);
        assert.ok(connect.mock.callCount() > 0, 'The same probe must see the actual purchase');
        await checkWrites({ ...purchase, originalAmountCents: 101, amountCents: 51 });
      });

      await t.test('QTE-02 rounds once and accepts both price limits and optional zero', async (s) => {
        const before = await state();
        const connect = s.mock.method(pg.Pool.prototype, 'connect');
        for (const [amountCents, discountPct, due] of [
          [2, 25, 2], [6, 25, 5], [102, 49, 52], [45, 30, 32], [1, 50, 1], [2_147_483_647, 50, 1_073_741_824],
          [99, 0, 99], [99, undefined, 99],
        ]) {
          await preview({ amountCents, discountPct }, 200, { amountCents: due });
          assert.deepEqual(await state(), before);
        }
        await preview('{"amountCents":4.50e1,"discountPct":30.00}', 200, { amountCents: 32 });
        await preview('{"amountCents":100e-2,"discountPct":0e500}', 200, { amountCents: 1 });
        await preview('\uFEFF{"amountCents":45,"discountPct":3E1}', 200, { amountCents: 32 });
        assert.deepEqual(await state(), before);
        assert.equal(connect.mock.callCount(), 0);
      });

      await t.test('QTE-03 rejects malformed previews and never acquires a connection', async (s) => {
        const before = await state();
        const connect = s.mock.method(pg.Pool.prototype, 'connect');
        for (const input of [
          '', '{', null, [], {}, { discountPct: 1 }, { ...tie, orderId: 'forbidden' }, { ...tie, extra: true },
          '{"amountCents":2147483647.0000001}',
          '{"amountCents":101,"discountPct":50.000000000000001}',
          '{"amountCents":1,"discountPct":1e-500}',
          '\uFEFF{"amountCents":1,"discountPct":1E-500}',
          String.raw`{"amount\u0043ents":1.0000000000000000001}`,
          ...[null, 0, -1, 2_147_483_648, 2 ** 53, 1.1, '100', true].map((amountCents) => ({ amountCents })),
          ...[null, -1, 0.5, 51, '10', true].map((discountPct) => ({ amountCents: 100, discountPct })),
        ]) {
          await preview(input, 400, { error: 'INVALID_QUOTE' });
          assert.deepEqual(await state(), before);
        }
        await preview(tie, 415, { error: 'UNSUPPORTED_MEDIA_TYPE' }, 'application/xml');
        await preview({ ...tie, extra: 'x'.repeat(17 * 1024) }, 413, { error: 'PAYLOAD_TOO_LARGE' });
        assert.deepEqual(await state(), before);
        assert.equal(connect.mock.callCount(), 0);
      });

      await t.test('QTE-04 previews even when neither database is reachable', async (s) => {
        const log = s.mock.method(process.stderr, 'write', () => true);
        const isolated = buildApi({
          orders: 'postgresql://127.0.0.1:1/orders',
          billing: 'postgresql://127.0.0.1:1/billing',
        });
        try {
          // At the start the server looks for unfinished invoices, in vain.
          while (!log.mock.callCount()) {
            await delay(5);
          }
          log.mock.restore();
          const connect = s.mock.method(pg.Pool.prototype, 'connect');
          const reply = await isolated.inject({ method: 'POST', url: '/orders/quote', payload: tie });
          assert.equal(reply.statusCode, 200);
          assert.deepEqual(reply.json(), { amountCents: 51 });
          assert.equal(connect.mock.callCount(), 0);
        } finally {
          await isolated.close();
        }
      });
    } finally {
      await api.close();
    }
  }, { beforeMigration: seedLegacyOrder });
});
