// The real server, killed with kill -9 while people save. Clients only repeat what got no answer, under the same number.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID as uuid } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { temporaryDatabase } from './cluster.mjs';

const root = new URL('../../', import.meta.url);
async function start(t, urls) {
  const child = spawn(process.execPath, ['apps/api/dist/server.js'], {
    cwd: root,
    env: { ORDERS_DATABASE_URL: urls.orders, BILLING_DATABASE_URL: urls.billing, PORT: '0' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  t.after(() => child.kill('SIGKILL'));
  let output = '';
  child.stdout.setEncoding('utf8').on('data', (text) => {
    output += text;
  });
  while (!output.includes('\n')) {
    assert.equal(child.exitCode, null, 'The server did not start');
    await sleep(20);
  }
  return {
    child,
    base: /http:\S+/.exec(output)[0],
    kill: async () => {
      child.kill('SIGKILL');
      await once(child, 'exit');
    },
  };
}
async function until(check, seconds) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(50)) {
    if (await check()) {
      return;
    }
  }
  assert.fail('Still not true after ' + seconds + ' s: ' + check);
}

void test('kill -9 in the middle of saving: every confirmed save is there once and every order gets one invoice', async (t) => {
  await temporaryDatabase(async ({ admin, urls }) => {
    let server = await start(t, urls);
    let repeated = 0;
    const clients = { working: true };
    const deadline = Date.now() + 180_000;
    // Everything a client may do: send, and when nobody answers send the very same thing again.
    async function save(method, path, version, body) {
      const headers = { 'content-type': 'application/json', 'idempotency-key': uuid(), ...(version && { 'if-match': `"${version}"` }) };
      while (clients.working && Date.now() < deadline) {
        const response = await fetch(server.base + path, { method, headers, body: JSON.stringify(body), signal: AbortSignal.timeout(20_000) })
          .then(async (reply) => ({ status: reply.status, body: await reply.json() }), () => undefined);
        if (response && response.status !== 500) {
          assert.equal(response.status, 200, JSON.stringify(response.body));
          return response.body;
        }
        repeated++;
        await sleep(20);
      }
      throw new Error('No answer for too long, or another client failed');
    }
    const people = 10;
    const orders = 6;
    const notes = 12;
    const killing = (async () => {
      let kills = 0;
      while (clients.working) {
        await sleep(40 + Math.random() * 200);
        await server.kill();
        kills++;
        server = await start(t, urls);
      }
      return kills;
    })();
    try {
      await Promise.all(Array.from({ length: people }, async (_, person) => {
        for (let i = 0; i < orders; i++) {
          const orderId = `${person}-${i}`;
          let { version } = await save('POST', '/orders', undefined, { orderId, amountCents: 100 });
          for (let n = 1; n <= notes; n++) {
            const doc = await save('PUT', `/orders/${orderId}/note`, version, { note: 'Note ' + n });
            assert.equal(doc.note, 'Note ' + n);
            version = doc.version;
          }
        }
      }));
    } finally {
      clients.working = false;
      await killing;
    }
    const kills = await killing;
    t.diagnostic(`${kills} kills, ${repeated} requests repeated`);
    assert.ok(kills >= 3 && repeated > 0, 'Nothing was interrupted');
    // Each note raised the version once. A note written twice would raise it twice.
    const { rows } = await admin.query('SELECT version, note, count(*)::int AS orders FROM orders.orders GROUP BY 1, 2');
    assert.deepEqual(rows, [{ version: 1 + notes, note: 'Note ' + notes, orders: people * orders }]);

    // An attempt cut in half is due again after 45 seconds. Move the clock instead of waiting.
    await admin.query("UPDATE orders.effects SET due_at = now() WHERE status = 'waiting'");
    await until(async () => (await admin.query("SELECT FROM orders.effects WHERE status <> 'done'")).rows.length === 0, 30);
    const invoices = await admin.query('SELECT count(*)::int AS n FROM billing.invoices WHERE amount_cents = 100');
    assert.equal(invoices.rows[0].n, people * orders);
    await server.kill();
  });
});

void test('an invoice that failed before a crash is issued by two restarted servers once, without any client', async (t) => {
  await temporaryDatabase(async ({ admin, urls }) => {
    // Every attempt leaves a trace, also one that Billing would only recognise as repeated.
    await admin.query('REVOKE INSERT ON billing.invoices FROM billing_app');
    const first = await start(t, urls);
    const ids = Array.from({ length: 20 }, (_, i) => 'crash-' + i);
    for (const orderId of ids) {
      const response = await fetch(first.base + '/orders', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'idempotency-key': uuid() },
        body: JSON.stringify({ orderId, amountCents: 100 }),
      });
      assert.equal((await response.json()).invoice, 'waiting');
    }
    await first.kill();
    await admin.query('GRANT INSERT ON billing.invoices TO billing_app');
    await admin.query('UPDATE orders.effects SET due_at = now()');
    const attempts = async () => (await admin.query('SELECT sum(attempts)::int AS n FROM orders.effects')).rows[0].n;
    const before = await attempts();
    const servers = await Promise.all([start(t, urls), start(t, urls)]);
    const read = async (orderId) => (await (await fetch(servers[0].base + '/orders/' + orderId)).json()).invoice;
    await until(async () => (await Promise.all(ids.map(read))).every((invoice) => invoice === 'issued'), 30);
    assert.equal(await attempts(), before + ids.length, 'Each invoice took one more attempt, whichever server made it');
    const { rows } = await admin.query('SELECT count(*)::int AS invoices, (SELECT count(*)::int FROM billing.saves) AS numbers FROM billing.invoices');
    assert.deepEqual(rows, [{ invoices: ids.length, numbers: ids.length }]);
    await Promise.all(servers.map((server) => server.kill()));
  });
});

void test('a server asked to stop ends in time even when Billing does not answer', async (t) => {
  await temporaryDatabase(async ({ admin, urls }) => {
    const server = await start(t, urls);
    await admin.query('BEGIN; LOCK TABLE billing.invoices IN EXCLUSIVE MODE');
    const response = await fetch(server.base + '/orders', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': uuid() },
      body: JSON.stringify({ orderId: 'slow', amountCents: 100 }),
      signal: AbortSignal.timeout(5000),
    });
    assert.equal((await response.json()).invoice, 'waiting');
    server.child.kill('SIGTERM');
    const [code] = await once(server.child, 'exit', { signal: AbortSignal.timeout(15_000) });
    assert.equal(code, 0);
    await admin.query('COMMIT');
    await admin.query('UPDATE orders.effects SET due_at = now()');
    const next = await start(t, urls);
    await until(async () => (await (await fetch(next.base + '/orders/slow')).json()).invoice === 'issued', 10);
    await next.kill();
  });
});
