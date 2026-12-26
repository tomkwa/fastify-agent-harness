// The accidents every save has to survive, on real PostgreSQL and with the rights an application login really has.
// Refunds, products and dispatches live only here. The product code of the template has none of them.
import assert from 'node:assert/strict';
import { randomUUID as uuid } from 'node:crypto';
import { after, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { openDocuments } from '../../packages/documents/dist/index.js';
import { Client } from 'pg';
import { temporaryDatabase } from './cluster.mjs';

const schema = `
  CREATE ROLE shop_owner NOLOGIN;
  CREATE ROLE shop_app LOGIN PASSWORD 'shop';
  CREATE SCHEMA shop AUTHORIZATION shop_owner;
  GRANT USAGE ON SCHEMA shop TO shop_app;
  ALTER DEFAULT PRIVILEGES FOR ROLE shop_owner IN SCHEMA shop GRANT SELECT, INSERT ON TABLES TO shop_app;
  GRANT USAGE ON SCHEMA documents TO shop_owner;
  CREATE ROLE importer LOGIN SUPERUSER PASSWORD 'importer';
  SET ROLE shop_owner;
  SELECT documents.is_module('shop');
  CREATE TABLE shop.orders (id text PRIMARY KEY, bought int NOT NULL DEFAULT 4, status text NOT NULL DEFAULT 'paid', deleted_at timestamptz);
  CREATE TABLE shop.refunds (id uuid PRIMARY KEY, order_id text NOT NULL REFERENCES shop.orders ON DELETE CASCADE, units int NOT NULL);
  CREATE TABLE shop.dispatches (id uuid PRIMARY KEY, order_id text NOT NULL);
  CREATE TABLE shop.products (id uuid PRIMARY KEY, name text NOT NULL DEFAULT 'Shoes', price int NOT NULL DEFAULT 100, stock int NOT NULL DEFAULT 10);
  CREATE TABLE shop.reservations (id uuid PRIMARY KEY, product_id uuid NOT NULL, qty int NOT NULL);
  CREATE TABLE shop.skus (sku text PRIMARY KEY);
  CREATE TABLE shop.brands (name text PRIMARY KEY);
  CREATE TABLE shop.logos (id uuid PRIMARY KEY, brand text NOT NULL);
  SELECT documents.is_document('shop.brands'), documents.is_part('shop.logos', 'shop.brands', 'brand');
  INSERT INTO shop.skus VALUES ('taken');
  CREATE TABLE shop.goods (id uuid PRIMARY KEY, name text NOT NULL DEFAULT 'Shoes', price int NOT NULL DEFAULT 100,
    stock int NOT NULL DEFAULT 1000 CHECK (stock >= 0), synced_at timestamptz, label text GENERATED ALWAYS AS (upper(name)) STORED);
  CREATE TABLE shop.holds (id uuid PRIMARY KEY, good_id uuid NOT NULL);
  CREATE TABLE shop.sales (id uuid PRIMARY KEY, good_id uuid NOT NULL);
  SET search_path = shop;
  SELECT documents.is_document('orders'), documents.is_part('refunds', 'orders', 'order_id');
  RESET search_path;
  SELECT documents.is_document('shop.products'), documents.is_part('shop.reservations', 'shop.products', 'product_id');
  SELECT documents.is_document('shop.goods', live => '{stock,synced_at}'), documents.is_part('shop.holds', 'shop.goods', 'good_id', live => true);
  SELECT documents.is_document('shop.sales');
  GRANT UPDATE (status, deleted_at), DELETE ON shop.orders TO shop_app;
  GRANT UPDATE (name, price, stock) ON shop.products, shop.goods TO shop_app;
  GRANT UPDATE (units) ON shop.refunds TO shop_app;
  GRANT DELETE ON shop.goods TO shop_app;
  RESET ROLE;`;

const never = 3_600_000;
let q, url, servers, stop, closed;
// One server. Without `retryEvery` it looks for unfinished effects only when it starts.
const open = (pay, retryEvery = never, report = () => {}) => openDocuments(url, 'shop', { pay }, { retryEvery, report });
// A server that lives as long as its test, so it never touches the effects of the next one.
function server(t, ...options) {
  const documents = open(...options);
  t.after(() => documents.close());
  return documents;
}
before(() => new Promise((ready, fail) => {
  closed = temporaryDatabase(async ({ admin }) => {
    await admin.query(schema);
    url = `postgresql://shop_app:shop@${admin.host}:${admin.port}/postgres`;
    q = async (text, ...values) => (await admin.query(text, values)).rows;
    servers = Array.from({ length: 10 }, () => open(async () => {}));
    ready();
    await new Promise((done) => {
      stop = done;
    });
    await Promise.all(servers.map((documents) => documents.close()));
  });
  closed.catch(fail);
}));
after(async () => {
  stop();
  await closed;
});

const refundsOf = (tx, id) => tx.selectFrom('refunds').select(['id', 'units']).where('order_id', '=', id).orderBy('id').execute();
async function readOrder(tx, id) {
  const row = await tx.selectFrom('orders').select(['id', 'bought', 'status']).where('id', '=', id).where('deleted_at', 'is', null).executeTakeFirst();
  return row && { ...row, refunds: await refundsOf(tx, id) };
}
async function readProduct(tx, id) {
  const row = await tx.selectFrom('products').select(['name', 'price', 'stock']).where('id', '=', id).executeTakeFirst();
  const reserved = await tx.selectFrom('reservations').select('qty').where('product_id', '=', id).execute();
  return row && { ...row, reserved: reserved.reduce((sum, { qty }) => sum + qty, 0) };
}
const orders = (i = 0) => servers[i % 10].document('orders', readOrder);
const products = (i = 0) => servers[i % 10].document('products', readProduct);
const goods = () => servers[0].document('goods', (tx, id) =>
  tx.selectFrom('goods').select(['name', 'price', 'stock']).where('id', '=', id).executeTakeFirst());
const sales = () => servers[1].document('sales', (tx, id) => tx.selectFrom('sales').select('good_id').where('id', '=', id).executeTakeFirst());

const code = (promise) => promise.then(() => 'ok', (error) => error.code ?? error.message);
const count = (list) => Object.fromEntries([...new Set(list)].map((x) => [x, list.filter((y) => y === x).length]));
const row = async (table, id) => (await q(`SELECT * FROM shop.${table} WHERE id = $1`, id))[0];
const add = (table) => async () => {
  const id = uuid();
  await q(`INSERT INTO shop.${table} (id) VALUES ($1)`, id);
  return id;
};
const [order, product, good] = ['orders', 'products', 'goods'].map(add);
const units = async (id) => Number((await q('SELECT coalesce(sum(units), 0) AS n FROM shop.refunds WHERE order_id = $1', id))[0].n);
const as = ({ version }, saveId = uuid()) => ({ version, saveId });
const refund = (kind, id, stamp, input = { units: 2 }) => kind.save(id, stamp, 'refund', input, async ({ tx }) => {
  await tx.insertInto('refunds').values({ id: stamp.saveId, order_id: id, units: 2 }).execute();
});
const status = (id, stamp, to, extra) => orders().save(id, stamp, 'status', { to }, async ({ tx }) => {
  await tx.updateTable('orders').set({ status: to }).where('id', '=', id).execute();
  await extra?.(tx);
});
const rename = (id, seen) => products().save(id, as(seen), 'rename', { name: 'Winter' }, async ({ tx }) => {
  await tx.updateTable('products').set({ name: 'Winter', price: seen.price, stock: seen.stock }).where('id', '=', id).execute();
});
const transfer = (a, seen, b) => products(1).with({ to: products().at(b) }).save(a, as(seen), 'transfer', { to: b }, async ({ tx }) => {
  await tx.updateTable('products').set({ stock: 5 }).where('id', '=', a).execute();
  await tx.updateTable('products').set((e) => ({ stock: e('stock', '+', 5) })).where('id', '=', b).execute();
});
const set = (id, seen, fields) => code(goods().save(id, as(seen), 'set', fields, async ({ tx }) => {
  await tx.updateTable('goods').set(fields).where('id', '=', id).execute();
}));
const none = () => Object.assign(new Error('No stock'), { code: 'NO_STOCK' });
function sell(goodId) {
  const id = uuid();
  return code(sales().with({ good: goods().at(goodId) }).create(id, uuid(), 'sell', { goodId }, async ({ tx }) => {
    await tx.insertInto('sales').values({ id, good_id: goodId }).execute();
    await tx.updateTable('goods').set((e) => ({ stock: e('stock', '-', 1) })).where('id', '=', goodId).execute();
  }));
}

void test('50 refunds at once from one screen write one', async () => {
  const id = await order();
  const doc = await orders().open(id);
  const results = await Promise.all(Array.from({ length: 50 }, (_, i) => code(refund(orders(i), id, as(doc)))));
  assert.deepEqual(count(results), { ok: 1, CHANGED: 49 });
  assert.equal(await units(id), 2);
});

void test('40 copies of one save on 10 servers write once and all succeed', async () => {
  const id = await order();
  const one = as(await orders().open(id));
  const results = await Promise.all(Array.from({ length: 40 }, (_, i) => code(refund(orders(i), id, one))));
  assert.deepEqual(count(results), { ok: 40 });
  assert.equal(await units(id), 2);
});

void test('a late repeat tells the truth after another refund and after the document is gone', async () => {
  const id = await order();
  const one = as(await orders().open(id));
  await refund(orders(), id, one);
  await refund(orders(), id, as(await orders().open(id)));
  assert.equal(await code(refund(orders(), id, one)), 'ok');
  assert.equal(await units(id), 4);
  await q('DELETE FROM shop.orders WHERE id = $1', id);
  assert.equal(await code(refund(orders(), id, one)), 'GONE');
});

void test('the second person is refused even when the author forgot to show the refunds', async () => {
  const narrow = servers[0].document('orders', (tx, id) => tx.selectFrom('orders').select('bought').where('id', '=', id).executeTakeFirst());
  const id = await order();
  const seen = await narrow.open(id);
  assert.deepEqual([await code(refund(narrow, id, as(seen))), await code(refund(narrow, id, as(seen)))], ['ok', 'CHANGED']);
  assert.equal(await units(id), 2);
});

void test('two functions that read differently hit one order at the same moment, 150 times', async () => {
  const short = servers[1].document('orders', async (tx, id) => ({ refunds: await refundsOf(tx, id) }));
  for (let i = 0; i < 150; i++) {
    const id = await order();
    const [x, y] = [await orders().open(id), await short.open(id)];
    await Promise.all([code(refund(orders(), id, as(x))), code(refund(short, id, as(y)))]);
    assert.equal(await units(id), 2);
  }
});

void test('an import changes the price during an edit: the edit is refused and the import stays', async () => {
  const id = await product();
  const seen = await products().open(id);
  await q('UPDATE shop.products SET price = 80 WHERE id = $1', id);
  assert.equal(await code(rename(id, seen)), 'CHANGED');
  assert.equal((await row('products', id)).price, 80);
});

void test('a transfer from A to B: an old screen of B never erases the stock, 150 times', async () => {
  for (let i = 0; i < 150; i++) {
    const [a, b] = [await product(), await product()];
    const [seenA, seenB] = [await products().open(a), await products().open(b)];
    if (i === 0) {
      await transfer(a, seenA, b);
      assert.equal(await code(rename(b, seenB)), 'CHANGED');
    } else {
      await Promise.all([transfer(a, seenA, b), code(rename(b, seenB))]);
    }
    assert.equal((await row('products', b)).stock, 15);
  }
});

// Takes pieces from B to A. The rule reads the state of B that the save gives, like any other author would.
const take = (a, seen, b, units, i = 1) => products(i).with({ source: products().at(b) }).save(a, as(seen), 'take', { b, units }, async ({ tx, others }) => {
  if (others.source.stock - others.source.reserved < units) {
    throw none();
  }
  await sleep(3);
  await tx.updateTable('products').set({ stock: others.source.stock - units }).where('id', '=', b).execute();
  await tx.updateTable('products').set((e) => ({ stock: e('stock', '+', units) })).where('id', '=', a).execute();
});

void test('a transfer and a reservation of the same pieces: the second document is locked and shown as it is now, 40 times', async () => {
  for (let i = 0; i < 40; i++) {
    const [a, b] = [await product(), await product()];
    const [seenA, seenB] = [await products().open(a), await products().open(b)];
    const reservation = as(seenB);
    await Promise.all([
      code(take(a, seenA, b, 6)),
      code(products(2).save(b, reservation, 'reserve', { qty: 6 }, async ({ tx, doc }) => {
        if (doc.stock - doc.reserved < 6) {
          throw none();
        }
        await sleep(3);
        await tx.insertInto('reservations').values({ id: reservation.saveId, product_id: b, qty: 6 }).execute();
      })),
    ]);
    const { stock, reserved } = await products().open(b);
    assert.ok(stock >= reserved, `stock ${stock}, reserved ${reserved}`);
  }
});

void test('two people take pieces for a document that stays the same: only one screen works', async () => {
  const [a, b] = [await product(), await product()];
  const seen = await products().open(a);
  const reserve = (i) => code(products(i).with({ from: products().at(b) }).save(a, as(seen), 'reserve', {}, async ({ tx }) => {
    await tx.updateTable('products').set({ name: seen.name }).where('id', '=', a).execute();
    await tx.updateTable('products').set((e) => ({ stock: e('stock', '-', 1) })).where('id', '=', b).execute();
  }));
  assert.deepEqual(count(await Promise.all([reserve(1), reserve(2)])), { ok: 1, CHANGED: 1 });
  assert.equal((await row('products', b)).stock, 9);
});

void test('manual SQL takes pieces of the second document at the same moment, 40 times', async () => {
  for (let i = 0; i < 40; i++) {
    const [a, b] = [await product(), await product()];
    await Promise.all([
      code(take(a, await products().open(a), b, 6)),
      sleep(i / 10).then(() => q('UPDATE shop.products SET stock = stock - 4 WHERE id = $1', b)),
    ]);
    const sum = (await row('products', a)).stock + (await row('products', b)).stock;
    assert.equal(sum, 16, 'Pieces came back or vanished');
  }
});

void test('opposite transfers between two documents wait for each other instead of failing, 40 times', async () => {
  for (let i = 0; i < 40; i++) {
    const [a, b] = [await product(), await product()];
    const [seenA, seenB] = [await products().open(a), await products().open(b)];
    // Each moves the version of the other, so one of them may be an old screen.
    const results = await Promise.all([code(take(a, seenA, b, 1)), code(take(b, seenB, a, 1, 2))]);
    assert.deepEqual(count(results), { ok: 1, CHANGED: 1 });
  }
});

void test('every save locks its documents in the same order, whichever of them is on the screen', async () => {
  const [a, b] = [await product(), await product()].sort();
  const [seenA, seenB] = [await products().open(a), await products().open(b)];
  const locks = async (granted) => (await q("SELECT FROM pg_locks WHERE locktype = 'advisory' AND granted = $1", granted)).length;
  await q('SELECT pg_advisory_lock(hashtextextended($1, 0))', 'shop.products/' + a);
  const saves = [code(take(a, seenA, b, 1)), code(take(b, seenB, a, 1, 2))];
  await until(async () => (await locks(false)) === 2);
  assert.equal(await locks(true), 1, 'A save that waits for the first document does not hold the second one yet');
  await q('SELECT pg_advisory_unlock(hashtextextended($1, 0))', 'shop.products/' + a);
  assert.deepEqual(count(await Promise.all(saves)), { ok: 1, CHANGED: 1 });
});

void test('a circle with an import does not reach the person: the save starts again', async () => {
  const other = new Client(url.replace('shop_app:shop', 'importer:importer'));
  await other.connect();
  try {
    // PostgreSQL chooses whom it ends. On a busy machine it may be the import, and then the test tries again.
    for (let ended; ended !== 'save';) {
      const [a, b] = [await product(), await product()].sort();
      const seen = await products().open(a);
      await other.query('BEGIN');
      await other.query('SELECT FROM shop.products WHERE id = $1 FOR UPDATE', [b]);
      // It holds A and waits for B.
      const saved = code(take(a, seen, b, 6));
      await until(async () => (await q('SELECT FROM pg_locks WHERE NOT granted')).length > 0);
      ended = await code(other.query('SELECT FROM shop.products WHERE id = $1 FOR UPDATE', [a])) === 'ok' ? 'save' : 'import';
      await other.query('COMMIT');
      assert.equal(await saved, 'ok');
      assert.deepEqual([(await row('products', a)).stock, (await row('products', b)).stock], [16, 4]);
    }
  } finally {
    await other.end();
  }
});

void test('a write to a document that the save did not name is refused with an explanation', async () => {
  const [a, b, new_] = [await product(), await product(), uuid()];
  const seen = await products().open(a);
  for (const write of [
    (tx) => tx.updateTable('products').set({ stock: 0 }).where('id', '=', b),
    (tx) => tx.insertInto('reservations').values({ id: uuid(), product_id: b, qty: 1 }),
    (tx) => tx.insertInto('products').values({ id: new_ }),
    (tx) => tx.deleteFrom('orders').where('id', '=', b),
  ]) {
    await q('INSERT INTO shop.orders (id) VALUES ($1) ON CONFLICT DO NOTHING', b);
    await assert.rejects(products().save(a, as(seen), 'both', {}, async ({ tx }) => {
      await tx.updateTable('products').set({ stock: 1 }).where('id', '=', a).execute();
      await write(tx).execute();
    }), /This save writes to shop\.\w+\/\S+ without naming it/);
  }
  assert.deepEqual([(await row('products', a)).stock, (await row('products', b)).stock], [10, 10]);
  // A named document may be new, and a uuid in capital letters is the same document.
  assert.equal(await code(products().with({ copy: products().at(new_.toUpperCase()) }).save(a.toUpperCase(), as(seen), 'copy', {}, async ({ tx, others }) => {
    assert.equal(others.copy, undefined);
    await tx.updateTable('products').set({ stock: 5 }).where('id', '=', a).execute();
    await tx.insertInto('products').values({ id: new_, stock: 5 }).execute();
  })), 'ok');
});

void test('sent, taken back, then a click on the old screen: refused and sent once', async () => {
  const id = await order();
  const old = await orders().open(id);
  const send = (tx) => tx.insertInto('dispatches').values({ id: uuid(), order_id: id }).execute();
  await status(id, as(old), 'shipped', send);
  await status(id, as(await orders().open(id)), 'paid');
  assert.equal(await code(status(id, as(old), 'shipped', send)), 'CHANGED');
  assert.equal((await q('SELECT FROM shop.dispatches WHERE order_id = $1', id)).length, 1);
});

void test('one number works for one save: another screen, action, input or document is refused', async () => {
  const id = await order();
  const one = as(await orders().open(id));
  await refund(orders(), id, one, { units: 2, reason: 'defect' });
  assert.equal(await code(refund(orders(), id, one, { reason: 'defect', units: 2 })), 'ok', 'The order of fields means nothing');
  const input = { units: 2, reason: 'defect' };
  const fresh = await orders().open(id);
  assert.equal(await code(refund(orders(), id, { ...one, version: fresh.version }, input)), 'SAVE_ID_REUSED');
  assert.equal(await code(orders().save(id, one, 'cancel', input, async () => {})), 'SAVE_ID_REUSED');
  assert.equal(await code(refund(orders(), id, one, { units: 3 })), 'SAVE_ID_REUSED');
  const other = await order();
  assert.equal(await code(refund(orders(), other, { ...one, version: '1.0' }, input)), 'SAVE_ID_REUSED');
  assert.deepEqual([await units(id), await units(other)], [2, 0]);
});

void test('reading cannot write and never shows old data under a new version', async () => {
  const id = await order();
  const writing = servers[0].document('orders', async (tx) => {
    await tx.updateTable('orders').set({ status: 'read' }).where('id', '=', id).execute();
  });
  assert.equal(await code(writing.open(id)), '25006');
  const slow = servers[0].document('orders', async (tx) => {
    const doc = await readOrder(tx, id);
    await q("UPDATE shop.orders SET status = 'sent' WHERE id = $1", id);
    return doc;
  });
  const { status: seen, version } = await slow.open(id);
  assert.deepEqual([seen, version], ['paid', '1.0']);
});

void test('a version that no screen could show is refused', async () => {
  const id = await order();
  for (const version of ['', '1', '1.', '1.0.0', '1.0 ', ' 1.0', '1.0x', '01.0', '1.0\n']) {
    assert.equal(await code(refund(orders(), id, as({ version }))), 'CHANGED', JSON.stringify(version));
  }
  assert.equal(await units(id), 0);
});

void test('a refused save leaves its number free, so the person can try again after a correction', async () => {
  const id = await order();
  const one = as(await orders().open(id));
  await assert.rejects(orders().save(id, one, 'refund', {}, async () => {
    throw new Error('Too many');
  }), /Too many/);
  assert.equal(await code(refund(orders(), id, one)), 'ok');
});

void test('a rule broken in the database is not tried again', async () => {
  const id = await order();
  const doc = await orders().open(id);
  let calls = 0;
  assert.equal(await code(orders().save(id, as(doc), 'sku', {}, async ({ tx }) => {
    calls++;
    await tx.insertInto('skus').values({ sku: 'taken' }).execute();
  })), '23505');
  assert.equal(calls, 1);
});

const buy = (i, id, saveId, accept) => orders(i).create(id, saveId, 'buy', { bought: 7 }, async ({ tx }) => {
  await tx.insertInto('orders').values({ id, bought: 7 }).execute();
}, accept);
void test('20 copies of one creation make one document, a taken id is refused', async () => {
  const [id, saveId] = [uuid(), uuid()];
  assert.deepEqual(count(await Promise.all(Array.from({ length: 20 }, (_, i) => code(buy(i, id, saveId))))), { ok: 20 });
  assert.equal((await orders().open(id)).bought, 7);
  assert.equal(await code(buy(0, id, uuid())), 'CHANGED');
});

void test('20 people create the same id at the same moment: one wins, the rest are refused or accepted by the author', async () => {
  const [strict, natural] = [uuid(), uuid()];
  assert.deepEqual(count(await Promise.all(Array.from({ length: 20 }, (_, i) => code(buy(i, strict, uuid()))))), { ok: 1, CHANGED: 19 });
  const seen = [];
  const accept = (existing) => seen.push(existing.bought);
  assert.deepEqual(count(await Promise.all(Array.from({ length: 20 }, (_, i) => code(buy(i, natural, uuid(), accept))))), { ok: 20 });
  assert.deepEqual(seen, Array(19).fill(7));
});

void test('a real and a soft removal work, and so does repeating them', async () => {
  for (const soft of [false, true]) {
    const remove = (tx, id) => soft
      ? tx.updateTable('orders').set({ deleted_at: new Date() }).where('id', '=', id)
      : tx.deleteFrom('orders').where('id', '=', id);
    const id = await order();
    const one = as(await orders().open(id));
    const run = () => orders().save(id, one, 'remove', {}, async ({ tx }) => {
      await remove(tx, id).execute();
    });
    assert.deepEqual([await code(run()), await code(run()), await orders().open(id)], ['GONE', 'GONE', undefined]);
    assert.equal(await code(refund(orders(), id, as(one))), 'NOT_FOUND');
    assert.equal(await code(buy(0, id, uuid())), soft ? 'CHANGED' : 'ok', 'The id of a softly removed document stays taken');
  }
});

void test('every change of a part, whoever makes it, moves the version its document shows', async () => {
  const [a, b, part] = [await order(), await order(), uuid()];
  const seen = await orders().open(a);
  await q('INSERT INTO shop.refunds VALUES ($1, $2, 1)', part, a);
  // The refund and the status are different fields. A person who has not seen the refund must not cancel the order.
  assert.equal(await code(status(a, as(seen), 'cancelled')), 'CHANGED');
  const versions = async () => [(await orders().open(a)).version, (await orders().open(b)).version];
  assert.deepEqual(await versions(), ['2.0', '1.0']);
  await q('UPDATE shop.refunds SET units = 2 WHERE id = $1', part);
  assert.deepEqual(await versions(), ['3.0', '1.0']);
  await q('UPDATE shop.refunds SET order_id = $2 WHERE id = $1', part, b);
  assert.deepEqual(await versions(), ['4.0', '2.0'], 'The place it leaves and the place it goes to');
  await q('DELETE FROM shop.refunds WHERE id = $1', part);
  assert.deepEqual(await versions(), ['4.0', '3.0']);
});

void test('a document is named by its primary key, whatever its name, and a table without one is refused', async () => {
  await q("INSERT INTO shop.brands VALUES ('Zima')");
  await q("INSERT INTO shop.logos VALUES ($1, 'Zima')", uuid());
  assert.equal((await q("SELECT version FROM shop.brands WHERE name = 'Zima'"))[0].version, 2);
  await q('CREATE TABLE shop.pairs (a int, b int, PRIMARY KEY (a, b))');
  await assert.rejects(q("SELECT documents.is_part('shop.logos', 'shop.pairs', 'brand')"), /shop\.pairs needs a primary key of exactly one column/);
  await assert.rejects(q("SELECT documents.is_no_document('shop.pairs', ' ')"), /Say why shop\.pairs is no document/);
  await q("SELECT documents.is_no_document('shop.pairs', 'Only a test')");
  await q('DROP TABLE shop.pairs');
});

void test('nobody chooses the version of a document, neither of a new one nor of an old one', async () => {
  const id = uuid();
  await q('INSERT INTO shop.orders (id, version, live_version) VALUES ($1, 2147483647, 5)', id);
  assert.equal((await orders().open(id)).version, '1.0');
  await q('UPDATE shop.orders SET version = 2147483647 WHERE id = $1', id);
  await q('UPDATE shop.orders SET version = 1 WHERE id = $1', id);
  assert.equal((await orders().open(id)).version, '3.0');
});

void test('a write that changes nothing raises no version, and a person who saves the same text again succeeds', async () => {
  const [id, goodId, part] = [await order(), await good(), uuid()];
  await q('INSERT INTO shop.refunds VALUES ($1, $2, 1)', part, id);
  await q('INSERT INTO shop.holds VALUES ($1, $2)', part, goodId);
  const versions = async () => [(await orders().open(id)).version, (await goods().open(goodId)).version];
  const before = await versions();
  await q('UPDATE shop.orders SET status = status, version = version WHERE id = $1', id);
  await q('UPDATE shop.refunds SET units = units WHERE id = $1', part);
  await q('UPDATE shop.goods SET stock = stock, price = price WHERE id = $1', goodId);
  await q('UPDATE shop.holds SET good_id = good_id WHERE id = $1', part);
  assert.equal(await code(status(id, as(await orders().open(id)), 'paid')), 'ok');
  assert.equal(await code(orders().save(id, as(await orders().open(id)), 'units', {}, async ({ tx }) => {
    await tx.updateTable('refunds').set({ units: 1 }).where('id', '=', part).execute();
  })), 'ok', 'Also when only a part is written');
  assert.deepEqual(await versions(), before);
});

void test('a write to a table that is no declared part is taken back with an explanation', async () => {
  const id = await order();
  const doc = await orders().open(id);
  const send = async ({ tx }) => {
    await tx.insertInto('dispatches').values({ id: uuid(), order_id: id }).execute();
  };
  await assert.rejects(orders().save(id, as(doc), 'send', {}, send), /documents\.is_part/);
  await assert.rejects(orders().create(id + '-new', uuid(), 'send', {}, send), /documents\.is_part/);
  assert.deepEqual(await q('SELECT FROM shop.dispatches WHERE order_id = $1', id), []);
});

void test('manual SQL adds a refund at the same moment: when it is first, the screen is refused, 40 times', async () => {
  for (let i = 0; i < 40; i++) {
    const id = await order();
    const mine = as(await orders().open(id));
    const [result] = await Promise.all([
      code(refund(orders(), id, mine)),
      q('INSERT INTO shop.refunds VALUES ($1, $2, 2)', uuid(), id),
    ]);
    assert.equal(await units(id), result === 'CHANGED' ? 2 : 4);
  }
});

void test('1500 different orders at once on 10 servers all succeed', async () => {
  const ids = (await q('INSERT INTO shop.orders (id) SELECT gen_random_uuid() FROM generate_series(1, 1500) RETURNING id')).map(({ id }) => id);
  const docs = await Promise.all(ids.map((id, i) => orders(i).open(id)));
  assert.deepEqual(count(await Promise.all(ids.map((id, i) => code(refund(orders(i), id, as(docs[i])))))), { ok: 1500 });
});

void test('KNOWN COST: without live, a sale refuses an edit of the description', async () => {
  const id = await product();
  const seen = await products().open(id);
  await q('UPDATE shop.products SET stock = stock - 1 WHERE id = $1', id);
  assert.equal(await code(rename(id, seen)), 'CHANGED');
});

void test('live: a sale during an edit does not stop it and the stock stays true', async () => {
  const id = await good();
  const seen = await goods().open(id);
  await sell(id);
  assert.equal(await set(id, seen, { name: 'Winter' }), 'ok');
  const { name, price, stock } = await row('goods', id);
  assert.deepEqual({ name, price, stock }, { name: 'Winter', price: 100, stock: 999 });
});

void test('live: 300 sales and 30 edits at once, no refusal and the exact stock', async () => {
  const id = await good();
  const results = [];
  const selling = Promise.all(Array.from({ length: 270 }, () => sell(id)));
  for (let i = 0; i < 30; i++) {
    const seen = await goods().open(id);
    await sell(id);
    results.push(await set(id, seen, { name: 'Text ' + i }));
  }
  assert.deepEqual(count(await selling), { ok: 270 });
  assert.deepEqual(count(results), { ok: 30 });
  const { name, stock } = await row('goods', id);
  assert.deepEqual({ name, stock }, { name: 'Text 29', stock: 700 });
});

void test('live: a form that sends the old stock back is refused, the sale does not vanish', async () => {
  const id = await good();
  const seen = await goods().open(id);
  await sell(id);
  assert.equal(await set(id, seen, { name: 'Winter', stock: seen.stock }), 'CHANGED');
  const { name, stock } = await row('goods', id);
  assert.deepEqual({ name, stock }, { name: 'Shoes', stock: 999 });
});

void test('live: two people correct the stock from one screen, the second is refused', async () => {
  const id = await good();
  const seen = await goods().open(id);
  assert.deepEqual([await set(id, seen, { stock: 1200 }), await set(id, seen, { stock: 1300 })], ['ok', 'CHANGED']);
  assert.equal((await row('goods', id)).stock, 1200);
});

void test('live: the other fields stay protected, also when both change together', async () => {
  const id = await good();
  const seen = await goods().open(id);
  await q('UPDATE shop.goods SET price = 80, stock = 5 WHERE id = $1', id);
  assert.equal(await set(id, seen, { name: 'Winter' }), 'CHANGED');
  assert.equal((await row('goods', id)).price, 80);
});

void test('live: a sync in the background and other holds do not disturb an edit', async () => {
  const id = await good();
  const seen = await goods().open(id);
  await q('UPDATE shop.goods SET synced_at = now() WHERE id = $1', id);
  await q('INSERT INTO shop.holds VALUES ($1, $2)', uuid(), id);
  assert.notEqual((await goods().open(id)).version, seen.version);
  assert.equal(await set(id, seen, { name: 'Winter' }), 'ok');
});

void test('live: an old screen is refused also when the stock came back to the value it shows', async () => {
  const id = await good();
  const seen = await goods().open(id);
  await q('UPDATE shop.goods SET stock = 999 WHERE id = $1', id);
  await q('UPDATE shop.goods SET stock = 1000 WHERE id = $1', id);
  assert.equal(await set(id, seen, { stock: 1000 }), 'CHANGED');
  assert.equal(await code(goods().save(id, as(seen), 'hold', {}, async ({ tx }) => {
    await tx.insertInto('holds').values({ id: uuid(), good_id: id }).execute();
  })), 'CHANGED', 'A live part counts too');
  assert.equal(await code(goods().save(id, as(seen), 'remove', {}, async ({ tx }) => {
    await tx.deleteFrom('goods').where('id', '=', id).execute();
  })), 'CHANGED', 'So does removing it with the stock');
  assert.equal(await set(id, seen, { name: 'Winter' }), 'ok');
  assert.equal(await set(id, await goods().open(id), { stock: 1000 }), 'ok');
});

// Effects. The provider is outside the database, so it is only an array of the numbers it received.
const paying = (documents) => documents.document('orders', readOrder);
const payout = (kind, id, stamp) => kind.save(id, stamp, 'refund', {}, async ({ tx, later }) => {
  await tx.insertInto('refunds').values({ id: stamp.saveId, order_id: id, units: 2 }).execute();
  await later('pay', { cents: 200 });
});
const down = async () => {
  throw new Error('Provider is down');
};
const effectOf = (saveId) => row('effects', saveId);
const due = (saveId) => q('UPDATE shop.effects SET due_at = now() WHERE id = $1', saveId);
async function until(check) {
  for (const end = Date.now() + 20_000; Date.now() < end; await sleep(10)) {
    if (await check()) {
      return;
    }
  }
  assert.fail('Still not true after 20 s: ' + check);
}

void test('an effect is performed at once, under the number of its save, once for 20 copies', async (t) => {
  const calls = [];
  const kind = paying(server(t, async (input, saveId) => {
    calls.push({ input, saveId });
  }));
  const id = await order();
  const one = as(await kind.open(id));
  const [first] = await Promise.all(Array.from({ length: 20 }, () => payout(kind, id, one)));
  assert.deepEqual(calls, [{ input: { cents: 200 }, saveId: one.saveId }]);
  assert.equal(first.refunds.length, 1);
  assert.deepEqual((await kind.open(id)).effects, [{ id: one.saveId, name: 'pay', status: 'done' }]);
});

void test('several effects of one save are performed once each, under numbers that never change', async (t) => {
  const calls = [];
  let works = false;
  const kind = paying(server(t, async (input, number) => {
    calls.push([input.to, number]);
    if (!works) {
      await down();
    }
  }, 10));
  const id = await order();
  const one = as(await kind.open(id), uuid().toUpperCase());
  const run = () => kind.save(id, one, 'split', {}, async ({ tx, later }) => {
    await tx.updateTable('orders').set({ status: 'split' }).where('id', '=', id).execute();
    await Promise.all(['Ala', 'Ola', 'Ela'].map((to) => later('pay', { to })));
  });
  const { effects } = await run();
  assert.deepEqual(effects.map(({ status: now }) => now), ['waiting', 'waiting', 'waiting']);
  const first = new Map(calls);
  assert.equal(new Set(first.values()).size, 3);
  assert.equal(first.get('Ala'), one.saveId.toLowerCase());
  works = true;
  await q("UPDATE shop.effects SET due_at = now() WHERE document = 'orders/' || $1", id);
  await until(async () => (await run()).effects.every(({ status: now }) => now === 'done'));
  assert.equal(calls.length, 6);
  assert.deepEqual(new Map(calls), first);
});

void test('an effect is a change even when the document stays the same: two people cannot plan it from one screen', async (t) => {
  const calls = [];
  const kind = paying(server(t, async (_input, saveId) => {
    calls.push(saveId);
  }));
  const id = await order();
  const seen = await kind.open(id);
  const pay = () => code(kind.save(id, as(seen), 'pay', {}, async ({ tx, later }) => {
    await tx.updateTable('orders').set({ status: 'paid' }).where('id', '=', id).execute();
    await later('pay', {});
  }));
  assert.deepEqual(count(await Promise.all([pay(), pay()])), { ok: 1, CHANGED: 1 });
  assert.equal(calls.length, 1);
});

void test('a refused save plans nothing', async (t) => {
  const calls = [];
  const kind = paying(server(t, async (_input, saveId) => {
    calls.push(saveId);
  }));
  const id = await order();
  const doc = await kind.open(id);
  await refund(kind, id, as(doc));
  const late = as(doc);
  assert.equal(await code(payout(kind, id, late)), 'CHANGED');
  await assert.rejects(kind.save(id, as(await kind.open(id)), 'pay', {}, ({ later }) => later('pay', {})), /documents\.is_part/);
  assert.deepEqual(calls, []);
  assert.deepEqual((await kind.open(id)).effects, []);
});

void test('a failed effect does not fail the save, and another server finishes it under the same number', async (t) => {
  const id = await order();
  const one = as(await orders().open(id));
  const doc = await payout(paying(server(t, down)), id, one);
  assert.equal(doc.refunds.length, 1);
  assert.deepEqual(doc.effects, [{ id: one.saveId, name: 'pay', status: 'waiting' }]);
  const calls = [];
  server(t, async (input, saveId) => {
    calls.push({ input, saveId });
  }, 20);
  await sleep(200);
  assert.deepEqual(calls, [], 'The next attempt waits a few seconds');
  await due(one.saveId);
  await until(async () => (await effectOf(one.saveId)).status === 'done');
  assert.deepEqual(calls, [{ input: { cents: 200 }, saveId: one.saveId }]);
});

void test('two servers finish 60 effects together and never the same one twice', async (t) => {
  const stamps = [];
  const broken = paying(server(t, down));
  for (let i = 0; i < 60; i++) {
    const id = await order();
    stamps.push(as(await broken.open(id)));
    await payout(broken, id, stamps.at(-1));
  }
  const calls = [];
  const [first, second] = ['first', 'second'].map((name) => async (_input, saveId) => {
    calls.push({ name, saveId });
    await sleep(15);
  });
  server(t, first, 5);
  server(t, second, 5);
  await q('UPDATE shop.effects SET due_at = now() WHERE id = ANY($1)', stamps.map(({ saveId }) => saveId));
  await until(async () => (await q(`SELECT FROM shop.effects WHERE status = 'done' AND id = ANY($1)`, stamps.map(({ saveId }) => saveId))).length === 60);
  assert.equal(calls.length, 60);
  assert.deepEqual(new Set(calls.map(({ saveId }) => saveId)), new Set(stamps.map(({ saveId }) => saveId)));
  assert.equal(new Set(calls.map(({ name }) => name)).size, 2, 'Both servers worked');
});

void test('after 8 attempts an effect stops, is logged once and shown as stuck, and can be resumed', async (t) => {
  const calls = [];
  const lines = [];
  let works = false;
  const documents = server(t, async (_input, saveId) => {
    calls.push(saveId);
    if (!works) {
      await down();
    }
  }, 10, (line) => lines.push(line));
  const kind = paying(documents);
  const id = await order();
  const one = as(await kind.open(id));
  await payout(kind, id, one);
  // Until its end the attempt keeps the effect for 45 seconds.
  await until(async () => (await q(
    "SELECT FROM shop.effects WHERE id = $1 AND attempts = 1 AND due_at < now() + interval '20 seconds'", one.saveId)).length === 1);
  const { due_at: next } = await effectOf(one.saveId);
  assert.ok(next > Date.now() + 1000 && next < Date.now() + 5000, 'The second attempt waits about 4 seconds');
  // Move the clock until it gives up.
  await until(async () => {
    await due(one.saveId);
    return (await effectOf(one.saveId)).status === 'stuck';
  });
  assert.deepEqual((await kind.open(id)).effects, [{ id: one.saveId, name: 'pay', status: 'stuck' }]);
  await until(() => lines.length > 0);
  assert.deepEqual(lines, [`ERROR shop.effects ${one.saveId} pay is stuck and needs a human. Error: Provider is down`]);
  await due(one.saveId);
  await sleep(200);
  assert.equal(calls.length, 8, 'It stopped');

  works = true;
  // The line from db/01-documents.sql, with the rights of the application login.
  await q('SET ROLE shop_app');
  await q(`UPDATE shop.effects SET status = 'waiting', attempts = 0, due_at = now() WHERE id = $1 AND status = 'stuck'`, one.saveId);
  await q('RESET ROLE');
  await until(async () => (await effectOf(one.saveId)).status === 'done');
  assert.deepEqual(calls, Array(9).fill(one.saveId));
});

void test('a server that dies in the last attempt does not leave the effect waiting for ever', async (t) => {
  const calls = [];
  const lines = [];
  const id = await order();
  const one = as(await orders().open(id));
  await payout(paying(server(t, down)), id, one);
  // What a killed server leaves behind: the attempt is counted, its result is not.
  await q('UPDATE shop.effects SET attempts = 8, due_at = now() WHERE id = $1', one.saveId);
  server(t, async (_input, saveId) => {
    calls.push(saveId);
  }, 10, (line) => lines.push(line));
  await until(async () => (await effectOf(one.saveId)).status === 'stuck');
  assert.deepEqual(calls, []);
  await until(() => lines.length > 0);
  assert.match(lines[0], /stopped during the last attempt/);
});

// Effects that some save left behind, the first one due the longest.
async function leave(t, inputs, attempts = 0) {
  t.after(() => q("UPDATE shop.effects SET status = 'done' WHERE status = 'waiting'"));
  const ids = inputs.map(() => uuid());
  for (const [i, input] of inputs.entries()) {
    await q(`INSERT INTO shop.effects (id, document, name, input, attempts, due_at)
      VALUES ($1, 'orders/none', 'pay', $2, $3, now() - interval '1 second' * $4::integer)`, ids[i], input, attempts, inputs.length - i);
  }
  return ids;
}
// A provider that answers when the test tells it to.
function hanging() {
  const calls = [];
  const pay = (input, saveId) => new Promise((resolve, reject) => {
    calls.push({ input, saveId, resolve, reject });
  });
  return { calls, pay };
}
// Without its limit the server would wait for ever, and so would the test.
const soon = { timeout: 30_000 };
// Moves only the clock of the server. Waiting for something real needs the real clock again.
function later(t, ms) {
  t.mock.timers.tick(ms);
  t.mock.timers.reset();
}
async function called(calls) {
  while (!calls.length) {
    await new Promise(setImmediate);
  }
}

void test('a person gets the answer after 3 seconds even when the effect is slow', soon, async (t) => {
  const { calls, pay } = hanging();
  const kind = paying(server(t, pay));
  const id = await order();
  const one = as(await kind.open(id));
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const saved = payout(kind, id, one);
  await called(calls);
  later(t, 3000);
  assert.deepEqual((await saved).effects, [{ id: one.saveId, name: 'pay', status: 'waiting' }]);
  calls[0].resolve();
  await until(async () => (await effectOf(one.saveId)).status === 'done');
});

void test('an attempt without an answer gives up before another server may start it', soon, async (t) => {
  const { calls, pay } = hanging();
  const lines = [];
  const [id] = await leave(t, [{}], 7);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  server(t, pay, 10, (line) => lines.push(line));
  await called(calls);
  assert.ok((await effectOf(id)).due_at > Date.now() + 35_000, 'Nobody else starts it before this one gives up');
  later(t, 30_000);
  await until(() => lines.length > 0);
  assert.deepEqual(lines, [`ERROR shop.effects ${id} pay is stuck and needs a human. Error: No answer within 30 seconds`]);
  assert.equal((await effectOf(id)).status, 'stuck');
});

void test('a slow effect holds up neither the others nor closing, and its late success still counts', soon, async (t) => {
  const { calls, pay } = hanging();
  const [slow, ...fast] = await leave(t, [{ slow: true }, {}, {}]);
  const documents = open((input, saveId) => (input.slow ? pay(input, saveId) : Promise.resolve()), 10);
  await until(async () => (await Promise.all(fast.map(effectOf))).every(({ status: now }) => now === 'done'));
  await due(slow);
  await sleep(50);
  assert.equal(calls.length, 1, 'The server that works on it does not start it again');
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const closed = documents.close();
  later(t, 5000);
  await closed;
  assert.equal((await effectOf(slow)).status, 'waiting');
  calls[0].resolve();
  await until(async () => (await effectOf(slow)).status === 'done');
});

void test('effects start in the order they became due, 10 at once, and none after closing', soon, async (t) => {
  const { calls, pay } = hanging();
  const ids = await leave(t, Array.from({ length: 25 }, () => ({})));
  const documents = open(pay, 10);
  await until(() => calls.length === 10);
  await sleep(50);
  assert.deepEqual(calls.map(({ saveId }) => saveId), ids.slice(0, 10));
  const closed = documents.close();
  calls.forEach(({ resolve }) => resolve());
  await closed;
  assert.equal(calls.length, 10);
});

void test('a failure while the server closes costs no attempt, because the module that performs it may be closed already', soon, async (t) => {
  const { calls, pay } = hanging();
  const lines = [];
  const [id] = await leave(t, [{}], 7);
  const documents = open(pay, 10, (line) => lines.push(line));
  await until(() => calls.length === 1);
  const closed = documents.close();
  calls[0].reject(new Error('driver has already been destroyed'));
  await closed;
  const { status, attempts } = await effectOf(id);
  assert.deepEqual([status, attempts, lines], ['waiting', 7, []]);
  server(t, async () => {});
  await until(async () => (await effectOf(id)).status === 'done');
});

void test('an older server leaves alone an effect that only a newer one knows', async (t) => {
  const [id] = await leave(t, [{}]);
  const older = openDocuments(url, 'shop', { email: async () => {} }, { retryEvery: 5, report: assert.fail });
  await sleep(100);
  await older.close();
  assert.deepEqual([(await effectOf(id)).status, (await effectOf(id)).attempts], ['waiting', 0]);
});

void test('two servers on one effect: whoever writes the result first is right, and only a true problem is logged', async (t) => {
  // The first server answers when the second one has already given up.
  const [dead] = await leave(t, [{}], 7);
  const lines = [];
  const slow = hanging();
  server(t, slow.pay, 10, (line) => lines.push(line));
  await until(() => slow.calls.length === 1);
  await due(dead);
  const other = open(async () => {}, 10, (line) => lines.push(line));
  await until(() => lines.length > 0);
  await other.close();
  slow.calls[0].resolve();
  await sleep(50);
  assert.deepEqual([(await effectOf(dead)).status, lines.length], ['stuck', 1]);

  // The second one fails for the last time after the first one has made it.
  const [paid] = await leave(t, [{}], 6);
  await until(() => slow.calls.length === 2);
  const second = hanging();
  server(t, second.pay, 10, (line) => lines.push(line));
  await due(paid);
  await until(() => second.calls.length === 1);
  slow.calls[1].resolve();
  await until(async () => (await effectOf(paid)).status === 'done');
  second.calls[0].reject(new Error('Too late'));
  await sleep(50);
  assert.deepEqual([(await effectOf(paid)).status, lines.length], ['done', 1]);
});

void test('a server finishes what was left behind as soon as it starts, and a module without effects never asks', async (t) => {
  const [left] = await leave(t, [{}]);
  server(t, async () => {});
  await until(async () => (await effectOf(left)).status === 'done');
  const lines = [];
  // Billing has no effects of its own, so it may not even have the table.
  const quiet = openDocuments(url, 'nowhere', {}, { retryEvery: 5, report: (line) => lines.push(line) });
  await sleep(100);
  await quiet.close();
  assert.deepEqual(lines, []);
});

void test('an idle connection that PostgreSQL ends is reported and the server works on', async (t) => {
  const lines = [];
  const mine = server(t, async () => {}, never, (line) => lines.push(line)).document('orders', async (tx) =>
    tx.selectNoFrom((e) => e.fn('pg_backend_pid').as('pid')).executeTakeFirst());
  const id = await order();
  const { pid } = await mine.open(id);
  await q('SELECT pg_terminate_backend($1)', pid);
  await until(() => lines.length > 0);
  assert.deepEqual(lines, ['Idle PostgreSQL connection lost.']);
  assert.notEqual((await mine.open(id)).pid, pid);
});

void test('a server lost in the middle of a save does not hold the document for long', async () => {
  const id = await order();
  const doc = await orders().open(id);
  await orders().save(id, as(doc), 'refund', {}, async ({ tx }) => {
    await tx.updateTable('orders').set({ status: 'sent' }).where('id', '=', id).execute();
    const [mine] = await tx.selectNoFrom((e) => e.fn('current_setting', [e.val('idle_in_transaction_session_timeout')]).as('limit')).execute();
    assert.equal(mine.limit, '10s');
  });
});
