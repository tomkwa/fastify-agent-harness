import assert from 'node:assert/strict';
import { Client } from 'pg';
import { readModules } from '../architecture/modules.ts';
import { demo, temporaryDatabase } from './cluster.mjs';

const report = (line) => process.stdout.write(line + '\n');
const modules = readModules();
// The shipped example: what its demo writes. Every other check below covers each module alike.
const expected = { orderId: 'demo-001', amountCents: 12_990, note: '', invoice: 'issued', version: '1.0' };
const demoRows = {
  'orders.orders': 'SELECT id, amount_cents FROM orders.orders',
  'billing.invoices': 'SELECT order_id AS id, amount_cents FROM billing.invoices',
};
const quote = (name) => '"' + name.replaceAll('"', '""') + '"';
let blocked = 0;

async function denied(client, sql, label) {
  // A syntax error, bad credentials or missing table must never count as a pass.
  await assert.rejects(client.query(sql), { code: '42501' }, label);
  blocked++;
  report(`PASS 42501  ${label}`);
}

// Every table each module's migrations created, with one real column for UPDATE probes.
async function tablesOf(admin, { name, schema, owner }) {
  const { rows } = await admin.query(
    `SELECT t.tablename, t.tableowner, c.column_name FROM pg_tables t
     JOIN information_schema.columns c ON c.table_schema = t.schemaname AND c.table_name = t.tablename
     WHERE t.schemaname = $1 AND c.ordinal_position = 1 ORDER BY t.tablename`,
    [schema],
  );
  assert.ok(rows.length, `Module ${name} has no table in schema ${schema}, so no denial can be probed`);
  return rows.map((row) => {
    assert.equal(row.tableowner, owner, `${schema}.${row.tablename} must belong to ${owner}`);
    return { label: `${schema}.${row.tablename}`, sql: quote(schema) + '.' + quote(row.tablename), column: quote(row.column_name) };
  });
}

// Every login is checked against every other module, so a new module cannot skip a pair.
async function probe(admin, url, module, tables) {
  const { name, login: role, owner } = module;
  const own = tables.get(name);
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    const { rows } = await client.query('SELECT current_user AS role, session_user AS login');
    assert.deepEqual(rows, [{ role, login: role }]);
    const declare = await client.query("SELECT has_schema_privilege('documents', 'USAGE') AS allowed");
    assert.equal(declare.rows[0].allowed, false, 'Only migration owners declare documents');
    for (const table of own) {
      // The login reads exactly what the migration owner stored in its own tables.
      const sql = `SELECT * FROM ${table.sql} ORDER BY 1`;
      assert.deepEqual((await client.query(sql)).rows, (await admin.query(sql)).rows);
      report(`PASS read    ${role} → ${table.label}`);
    }

    const reject = (sql, label) => denied(client, sql, role + ' · ' + label);
    for (const peer of modules.filter((other) => other.name !== name)) {
      const acl = await client.query("SELECT has_schema_privilege($1, 'USAGE') AS visible", [peer.schema]);
      assert.equal(acl.rows[0].visible, false, 'Foreign schema leaked USAGE');
      for (const foreign of tables.get(peer.name)) {
        await reject(`SELECT * FROM ${foreign.sql}`, 'foreign SELECT ' + foreign.label);
        await reject(`SELECT * FROM ${own[0].sql} a JOIN ${foreign.sql} b ON true`, 'cross JOIN ' + foreign.label);
        await reject(`UPDATE ${foreign.sql} SET ${foreign.column} = ${foreign.column}`, 'foreign UPDATE ' + foreign.label);
        await reject(`INSERT INTO ${foreign.sql} DEFAULT VALUES`, 'foreign INSERT ' + foreign.label);
        await reject(`DELETE FROM ${foreign.sql}`, 'foreign DELETE ' + foreign.label);
        await client.query(`SET search_path = ${peer.schema}, pg_catalog`);
        await reject(`SELECT * FROM ${foreign.sql}`, 'changed search_path ' + foreign.label);
        await client.query('RESET search_path');

        // Isolate the table-level defense from the schema-level defense.
        await admin.query(`GRANT USAGE ON SCHEMA ${peer.schema} TO ${role}`);
        try {
          await reject(`SELECT * FROM ${foreign.sql}`, 'foreign SELECT even with schema USAGE ' + foreign.label);
        } finally {
          await admin.query(`REVOKE USAGE ON SCHEMA ${peer.schema} FROM ${role}`);
        }
      }
      await reject(`SET ROLE ${peer.login}`, 'switch module ' + peer.name);
    }
    for (const table of own) {
      await reject(`UPDATE ${table.sql} SET ${table.column} = ${table.column}`, 'immutable ledger UPDATE ' + table.label);
      await reject(`DELETE FROM ${table.sql}`, 'immutable ledger DELETE ' + table.label);
    }
    await reject(`SET ROLE ${owner}`, 'elevate to migration owner');
    await reject(`CREATE TABLE ${module.schema}.forbidden (id integer)`, 'DDL on own schema');
    await reject('CREATE TABLE public.forbidden (id integer)', 'DDL on public');

    // Exercise defaults on an actual table created after initial migrations.
    await admin.query(`BEGIN; SET LOCAL ROLE ${owner};
      CREATE TABLE ${module.schema}.acl_probe (id serial PRIMARY KEY);
      COMMIT;`);
    const created = await client.query(`INSERT INTO ${module.schema}.acl_probe DEFAULT VALUES RETURNING id`);
    assert.equal(created.rows[0].id, 1);
    report(`PASS grants  ${role} can use a newly migrated table and sequence`);
  } finally {
    await client.end();
  }
}

await temporaryDatabase(async ({ admin, urls }) => {
  const { rows } = await admin.query('SHOW server_version');
  report('PostgreSQL ' + rows[0].server_version);
  assert.deepEqual(Object.keys(urls).sort(), modules.map(({ name }) => name).sort(), 'Provision every registered module');
  const tables = new Map();
  for (const module of modules) {
    tables.set(module.name, await tablesOf(admin, module));
  }
  // A table outside every module schema would escape the probes below.
  const stray = await admin.query(
    `SELECT schemaname || '.' || tablename AS name FROM pg_tables
     WHERE schemaname NOT IN ('pg_catalog', 'information_schema') AND NOT schemaname = ANY($1)`,
    [modules.map(({ schema }) => schema)],
  );
  assert.deepEqual(stray.rows, [], 'Every table must live in a registered module schema');

  const race = await Promise.all([demo(urls), demo(urls)]);
  // The second order under the same ID may answer while the first one is still issuing the invoice.
  assert.ok(race.some(({ invoice }) => invoice === 'issued'));
  assert.deepEqual(race.map((order) => ({ ...order, invoice: 'issued' })), [expected, expected]);
  assert.deepEqual(await demo(urls), expected);
  report('PASS demo    concurrent and repeated runs with the same ID');
  for (const sql of Object.values(demoRows)) {
    assert.deepEqual((await admin.query(sql)).rows, [{ id: expected.orderId, amount_cents: expected.amountCents }]);
  }
  // Simulate conflicting data in the disposable cluster, restoring it before ACL checks.
  await admin.query('UPDATE orders.orders SET amount_cents = 1');
  await assert.rejects(demo(urls), (err) => err.code === 1 && err.stderr.includes('POST /orders status 409'));
  await admin.query('UPDATE orders.orders SET amount_cents = $1', [expected.amountCents]);
  report('PASS demo    conflicting amount rejected on orders.orders');
  for (const module of modules) {
    await probe(admin, urls[module.name], module, tables);
  }
  // The probes above try single statements. Compare effective grants too, so TRUNCATE or a column grant cannot slip by.
  // db/01-documents.sql lets every login move the counters of its documents and the state of its effects, nothing more.
  const { rows: excess } = await admin.query(
    `SELECT r.login || ' has ' || p || coalesce(' (' || cols || ')', '') || ' on ' || t.schemaname || '.' || t.tablename AS excess
     FROM pg_tables t CROSS JOIN unnest($1::text[], $2::text[]) AS r(login, schema)
     CROSS JOIN unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER', 'MAINTAIN']) AS p
     CROSS JOIN format('%I.%I', t.schemaname, t.tablename) AS name
     CROSS JOIN LATERAL (
       SELECT string_agg(column_name, ', ' ORDER BY ordinal_position) AS cols FROM information_schema.columns
       WHERE table_schema = t.schemaname AND table_name = t.tablename
         AND CASE WHEN p IN ('SELECT', 'INSERT', 'UPDATE', 'REFERENCES') THEN has_column_privilege(r.login, name, column_name, p) END
         AND NOT (t.schemaname = r.schema AND p = 'UPDATE' AND (column_name IN ('version', 'live_version')
           OR t.tablename = 'effects' AND column_name IN ('status', 'attempts', 'due_at')))
     ) AS granted
     WHERE t.schemaname = ANY($2) AND NOT (t.schemaname = r.schema AND p IN ('SELECT', 'INSERT'))
       AND (cols IS NOT NULL OR has_table_privilege(r.login, name, p))
     ORDER BY 1`,
    [modules.map(({ login }) => login), modules.map(({ schema }) => schema)],
  );
  // An approved policy exception is one exact line here: what a person may change or delete.
  assert.deepEqual(excess.map((row) => row.excess), [
    'orders_app has UPDATE (note) on orders.orders',
  ], 'A login may only SELECT and INSERT in its own tables');
  report(`PASS DB      ${blocked} forbidden operations rejected with SQLSTATE 42501 for ${modules.length} logins`);
});
