// The accidents that every saving route of tools/routes/public.json has to survive. A new route gets them by itself,
// its author only adds the example: one sample document and two valid bodies, which DELETE does not have. $new is a fresh
// id each time.
import assert from 'node:assert/strict';
import { randomUUID as uuid } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { buildApi } from '../../apps/api/dist/app.js';
import { readModules } from '../architecture/modules.ts';
import { temporaryDatabase } from './cluster.mjs';

const routes = Object.entries(JSON.parse(readFileSync(new URL('../routes/public.json', import.meta.url), 'utf8')));
const schemas = readModules().map(({ schema }) => schema);
// 410 means saved too: the save removed its document.
const saved = ({ status }) => status === 200 || status === 410;
const address = (id, path) => path.replaceAll(/:\w+/g, encodeURIComponent(id));
const added = (before, after) => Object.fromEntries(Object.keys(after).map((table) => [table, after[table] - before[table]]));

void test('accidents of every saving route', async (t) => {
  await temporaryDatabase(async ({ admin, urls }) => {
    const api = buildApi(urls);
    const q = async (text) => (await admin.query(text)).rows;
    // Every row of every module, once the effects have ended.
    async function state() {
      for (let i = 0; i < 100; i++) {
        const waiting = await Promise.all(schemas.map((schema) => q(`SELECT FROM ${schema}.effects WHERE status = 'waiting'`)));
        if (!waiting.flat().length) {
          break;
        }
        await sleep(50);
      }
      const tables = await q('SELECT schemaname, tablename FROM pg_tables ORDER BY 1, 2');
      const rows = {};
      for (const { schemaname, tablename } of tables.filter((table) => schemas.includes(table.schemaname))) {
        rows[schemaname + '.' + tablename] = await q(`SELECT to_jsonb(x) AS row FROM ${schemaname}.${tablename} x ORDER BY x::text`);
      }
      return rows;
    }
    const counts = async () => Object.fromEntries(Object.entries(await state()).map(([table, rows]) => [table, rows.length]));

    for (const [name, { method, path, example }] of routes.filter(([, rule]) => rule.access === 'write')) {
      const changes = example.document !== undefined;
      // A new document as a person sees it before the save. A route that creates one starts from an empty screen.
      async function screen() {
        const id = uuid();
        if (!changes) {
          return { id };
        }
        await admin.query(example.document.replaceAll('$new', id));
        const read = routes.find(([, rule]) => rule.access === 'read' && path.startsWith(rule.path));
        assert.ok(read, `Add the route that shows the document of ${name}, so a person knows its version`);
        const shown = await api.inject(address(id, read[1].path));
        assert.equal(shown.statusCode, 200, `The example document of ${name} cannot be read. ${shown.body}`);
        return { id, version: shown.json().version };
      }
      const [a, b] = example.bodies ?? [{}, {}];
      async function send({ id, version }, body, number = uuid(), headers = {}) {
        const reply = await api.inject({
          method,
          url: address(id, path),
          headers: { 'idempotency-key': number, ...(changes && { 'if-match': `"${version}"` }), ...headers },
          payload: JSON.parse(JSON.stringify(body).replaceAll('$new', id)),
        });
        return { status: reply.statusCode, ...reply.json() };
      }
      const untouched = async (what, run) => {
        const before = await state();
        await run();
        assert.deepEqual(await state(), before, `${what} left something behind`);
      };

      await t.test(`${method} ${path}`, async (s) => {
        const before = await counts();
        const document = await screen();
        const once = await send(document, a);
        assert.ok(saved(once), `The first example body of ${name} was refused: ${JSON.stringify(once)}`);
        const one = added(before, await counts());
        assert.notEqual(once.version, document.version, `The first example body of ${name} changes nothing`);

        await s.test('20 copies at once are one save', async () => {
          const [start, number, seen] = [await counts(), uuid(), await screen()];
          const copies = await Promise.all(Array.from({ length: 20 }, () => send(seen, a, number)));
          assert.deepEqual(copies.filter((copy) => !saved(copy)), []);
          assert.deepEqual(new Set(copies.map(({ version }) => version)), new Set([once.version]));
          assert.deepEqual(added(start, await counts()), one);
        });

        if (example.bodies) {
          await s.test('one number with another body is refused', async () => {
            const [number, seen] = [uuid(), await screen()];
            await send(seen, a, number);
            await untouched('The refused copy', async () => {
              const { status, error } = await send(seen, b, number);
              assert.deepEqual([status, error], [409, 'SAVE_ID_REUSED']);
            });
          });
        }

        await s.test('an old screen is refused and its number stays free', async () => {
          const [number, seen] = [uuid(), await screen()];
          const { version } = await send(seen, a);
          await untouched('The old screen', async () => {
            const { status, error } = await send(seen, b, number);
            const refusals = once.status === 410 ? [404] : changes ? [412] : [409, 412];
            assert.ok(refusals.includes(status), `${status} ${error}`);
          });
          if (changes && version) {
            assert.ok(saved(await send({ ...seen, version }, b, number)));
          }
        });

        await s.test('two people at once: one saves, one is refused', async () => {
          const [start, seen] = [await counts(), await screen()];
          const both = await Promise.all([send(seen, a), send(seen, b)]);
          assert.equal(both.filter(saved).length, 1, JSON.stringify(both));
          assert.ok([404, 409, 412].includes(both.find((reply) => !saved(reply)).status), JSON.stringify(both));
          assert.deepEqual(added(start, await counts()), one);
        });

        await s.test('a request without its number or version is refused', async () => {
          const seen = await screen();
          await untouched('The bad request', async () => {
            for (const header of ['idempotency-key', ...(changes ? ['if-match'] : [])]) {
              assert.equal((await send(seen, a, uuid(), { [header]: '' })).status, 400, header);
            }
          });
        });
      });
    }
    await api.close();
  });
});
