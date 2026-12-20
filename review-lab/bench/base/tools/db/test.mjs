import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Client } from 'pg';
import { demo, temporaryDatabase } from './cluster.mjs';

const report = (line) => process.stdout.write(line + '\n');
const manifest = new URL('../architecture/modules.json', import.meta.url);
const { modules } = JSON.parse(await readFile(manifest, 'utf8'));
const tables = { orders: 'orders.orders', billing: 'billing.invoices' };
const expected = { orderId: 'demo-001', amountCents: 12_990, status: 'invoiced' };
let blocked = 0;

async function denied(client, sql, label) {
  // A syntax error, bad credentials or missing table must never count as a pass.
  await assert.rejects(client.query(sql), { code: '42501' }, label);
  blocked++;
  report(`PASS 42501  ${label}`);
}

async function probe(admin, url, name, peer) {
  const role = name + '_app';
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    const { rows } = await client.query('SELECT current_user AS role, session_user AS login');
    assert.deepEqual(rows, [{ role, login: role }]);
    // The sample app must have written the expected records to the real tables.
    const pk = name === 'orders' ? 'id' : 'order_id';
    const result = await client.query(`SELECT ${pk} AS id, amount_cents FROM ${tables[name]}`);
    assert.deepEqual(result.rows, [{ id: expected.orderId, amount_cents: expected.amountCents }]);
    report(`PASS read    ${role} → ${tables[name]}`);

    const acl = await client.query("SELECT has_schema_privilege($1, 'USAGE') AS visible", [peer]);
    assert.equal(acl.rows[0].visible, false, 'Foreign schema leaked USAGE');
    const reject = (sql, label) => denied(client, sql, role + ' · ' + label);
    await reject(`SELECT * FROM ${tables[peer]}`, 'foreign SELECT');
    await reject('SELECT * FROM orders.orders o JOIN billing.invoices i ON o.id = i.order_id', 'cross JOIN');
    await reject(`UPDATE ${tables[peer]} SET amount_cents = 1`, 'foreign UPDATE');
    const foreignValues = peer === 'orders' ? "('other-id', 1, 1, 0)" : "('other-id', 1)";
    await reject(`INSERT INTO ${tables[peer]} VALUES ${foreignValues}`, 'foreign INSERT');
    await reject(`DELETE FROM ${tables[peer]}`, 'foreign DELETE');
    await reject(`UPDATE ${tables[name]} SET amount_cents = 1`, 'immutable ledger UPDATE');
    await reject(`DELETE FROM ${tables[name]}`, 'immutable ledger DELETE');
    await reject(`SET ROLE ${peer}_app`, 'switch module');
    await reject(`SET ROLE ${name}_owner`, 'elevate to migration owner');
    await reject(`CREATE TABLE ${name}.forbidden (id integer)`, 'DDL on own schema');
    await reject('CREATE TABLE public.forbidden (id integer)', 'DDL on public');
    await client.query(`SET search_path = ${peer}, pg_catalog`);
    await reject(`SELECT * FROM ${tables[peer]}`, 'changed search_path');

    // Isolate the table-level defense from the schema-level defense.
    await admin.query(`GRANT USAGE ON SCHEMA ${peer} TO ${role}`);
    try {
      await reject(`SELECT * FROM ${tables[peer]}`, 'foreign SELECT even with schema USAGE');
    } finally {
      await admin.query(`REVOKE USAGE ON SCHEMA ${peer} FROM ${role}`);
    }

    // Exercise defaults on an actual table created after initial migrations.
    await admin.query(`BEGIN; SET LOCAL ROLE ${name}_owner;
      CREATE TABLE ${name}.acl_probe (id serial PRIMARY KEY);
      COMMIT;`);
    const created = await client.query(`INSERT INTO ${name}.acl_probe DEFAULT VALUES RETURNING id`);
    assert.equal(created.rows[0].id, 1);
    report(`PASS grants  ${role} can use a newly migrated table and sequence`);
  } finally {
    await client.end();
  }
}

await temporaryDatabase(async ({ admin, urls }) => {
  const { rows } = await admin.query('SHOW server_version');
  report('PostgreSQL ' + rows[0].server_version);
  assert.deepEqual(Object.keys(modules).sort(), Object.keys(tables).sort(), 'Cover every registered module');
  for (const [name, table] of Object.entries(tables)) {
    assert.equal(modules[name].schema, table.split('.')[0]);
    const created = await admin.query(
      'SELECT tableowner FROM pg_tables WHERE schemaname = $1 AND tablename = $2',
      table.split('.'),
    );
    assert.equal(created.rows[0]?.tableowner, name + '_owner');
  }
  const race = await Promise.all([demo(urls), demo(urls)]);
  assert.deepEqual(race, [expected, expected]);
  assert.deepEqual(await demo(urls), expected);
  report('PASS demo    concurrent and repeated runs with the same ID');
  // Simulate conflicting data in the disposable cluster, restoring it before ACL checks.
  for (const table of ['orders.orders', 'billing.invoices']) {
    await admin.query(`UPDATE ${table} SET amount_cents = 1`);
    await assert.rejects(demo(urls), (err) => err.code === 1 && err.stderr.includes('POST /orders status 409'));
    await admin.query(`UPDATE ${table} SET amount_cents = $1`, [expected.amountCents]);
    report(`PASS demo    conflicting amount rejected on ${table}`);
  }
  await probe(admin, urls.orders, 'orders', 'billing');
  await probe(admin, urls.billing, 'billing', 'orders');
  report(`PASS DB      ${blocked} forbidden operations rejected with SQLSTATE 42501`);
});
