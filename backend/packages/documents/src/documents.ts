import { Kysely, PostgresDialect, sql } from 'kysely';
import type { Transaction } from 'kysely';
import pg from 'pg';

// saveId is the number of this save. Repeating it never writes twice. version is what the person had on the screen.
export interface Save {
  readonly saveId: string;
  readonly version: string;
}
interface EffectStatus {
  readonly id: string;
  readonly name: string;
  readonly status: 'waiting' | 'done' | 'stuck';
}
export type Versioned<Doc> = Doc & { readonly version: string; readonly effects: ReadonlyArray<EffectStatus> };
export interface Options {
  // A line for the log. It never contains the connection.
  readonly report: (problem: string) => void;
  // How often this server looks for effects that were left unfinished, in milliseconds. The first time is at the start.
  readonly retryEvery: number;
}
interface State {
  readonly version: string;
  // Whether this transaction wrote to the document. A write that changes nothing keeps the version, so PostgreSQL tells it.
  readonly written: boolean;
  readonly liveWritten: boolean;
}
interface Place<DB, Doc> {
  readonly name: string;
  readonly lock: (tx: Transaction<DB>) => Promise<State | undefined>;
  readonly look: (tx: Transaction<DB>) => Promise<Doc | undefined>;
}
type Places<DB, Others> = { readonly [Name in keyof Others]: Place<DB, Others[Name]> };
type Shown<Others> = { [Name in keyof Others]?: Others[Name] | undefined };
interface Change<DB, Effects, Others> {
  readonly tx: Transaction<DB>;
  // The other documents of this save as they are now. Nobody changes them before it ends.
  readonly others: Shown<Others>;
  // Plans one effect outside this document. It is saved with the document and performed after the commit.
  readonly later: <Name extends keyof Effects & string>(name: Name, input: Effects[Name]) => Promise<void>;
}

// Attempts wait 4 s, 16 s, 64 s and so on, about 6 hours together. Payment providers may forget a number after 24 hours.
const ATTEMPTS = 8;
// An attempt gives up well before its 45 seconds end. After them another server may start the same effect.
const GIVE_UP = 30_000;
// The answer to a person waits this long for an effect and then shows it as waiting.
const ANSWER = 3000;
// Closing waits this long for effects that have started. Another server repeats the ones that did not make it.
const CLOSE = 5000;
// So many effects run at once, so a slow one does not hold up the others.
const AT_ONCE = 10;

// Stops waiting, not the work. False means that the time ran out.
async function within(ms: number, work: Promise<unknown>): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<boolean>((resolve) => {
    timer = setTimeout(resolve, ms, false);
  });
  try {
    return await Promise.race([work.then(() => true), late]);
  } finally {
    clearTimeout(timer);
  }
}

const refuse = (code: string) => Object.assign(new Error(code), { code });

// A module never sees its connection. Reading is read-only in PostgreSQL and the only way to write is create() or save().
// An effect gets a number that stays the same in every attempt. The receiver must recognise it, because an effect may be
// repeated, also while a call that gave no answer in time is still going on.
export function openDocuments<DB, Effects = Record<never, never>>(
  connectionString: string,
  schema: string,
  perform: { readonly [Name in keyof Effects]: (input: Effects[Name], number: string) => Promise<void> },
  { report, retryEvery }: Options,
) {
  // A server that loses power in the middle of a save must not hold the document for hours.
  const pool = new pg.Pool({ connectionString, max: 3, idle_in_transaction_session_timeout: 10_000 });
  pool.on('error', () => report('Idle PostgreSQL connection lost.'));
  // The pool listens only to idle clients. Without this, losing a connection in use would stop the process.
  pool.on('connect', (client) => client.on('error', () => {}));
  const client = new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
  const db = client.withSchema(schema);
  const saves = sql.table(schema + '.saves');
  const effects = sql.table(schema + '.effects');

  interface Effect {
    readonly id: string;
    readonly name: keyof Effects & string;
    readonly input: Effects[keyof Effects & string];
    readonly attempts: number;
  }
  let closing = false;
  async function attempt({ id, name, input, attempts }: Effect): Promise<void> {
    try {
      if (attempts > ATTEMPTS) {
        throw new Error('The server stopped during the last attempt');
      }
      if (!(await within(GIVE_UP, perform[name](input, id)))) {
        throw new Error(`No answer within ${GIVE_UP / 1000} seconds`);
      }
      await sql`UPDATE ${effects} SET status = 'done' WHERE id = ${id} AND status = 'waiting'`.execute(db);
    } catch (error) {
      if (closing) {
        // The module that performs it may already be closed, so this says nothing about the effect. The next server tries again.
        await sql`UPDATE ${effects} SET attempts = attempts - 1, due_at = now()
          WHERE id = ${id} AND attempts = ${attempts} AND status = 'waiting'`.execute(db);
        return;
      }
      const status = attempts < ATTEMPTS ? 'waiting' : 'stuck';
      const { numAffectedRows } = await sql`
        UPDATE ${effects} SET status = ${status}, due_at = now() + interval '1 second' * 4 ^ ${attempts}::integer
        WHERE id = ${id} AND attempts = ${attempts} AND status = 'waiting'`.execute(db);
      if (status === 'stuck' && numAffectedRows) {
        report(`ERROR ${schema}.effects ${id} ${name} is stuck and needs a human. ${String(error)}`);
      }
    }
  }

  const running = new Map<string, Promise<void>>();
  const unfinished = (error: unknown) => report(`Cannot finish ${schema}.effects now. ${String(error)}`);
  // Starts one waiting effect. The new due_at keeps every other server away from it. During a deployment a newer server may
  // plan an effect that this one does not know yet.
  async function start(number?: string): Promise<boolean> {
    try {
      const { rows: [effect] } = await sql<Effect>`
        UPDATE ${effects} SET attempts = attempts + 1, due_at = now() + interval '45 seconds'
        WHERE id = (SELECT id FROM ${effects} WHERE status = 'waiting' AND due_at <= now() AND id <> ALL(${[...running.keys()]}::uuid[])
                      AND name = ANY(${Object.keys(perform)})
                      ${number ? sql`AND id = ${number}` : sql``}
                    ORDER BY due_at LIMIT 1 FOR UPDATE SKIP LOCKED)
        RETURNING id, name, input, attempts`.execute(db);
      if (effect) {
        running.set(effect.id, attempt(effect).catch(unfinished).finally(() => running.delete(effect.id)));
      }
      return effect !== undefined;
    } catch (error) {
      unfinished(error);
      return false;
    }
  }

  let retrying: Promise<void> | undefined;
  async function retry() {
    while (!closing && (await start())) {
      if (running.size >= AT_ONCE) {
        await Promise.race(running.values());
      }
    }
    retrying = undefined;
  }
  let timer: NodeJS.Timeout | undefined;
  if (Object.keys(perform).length) {
    retrying = retry();
    timer = setInterval(() => {
      retrying ??= retry();
    }, retryEvery);
  }

  // PostgreSQL breaks a circle of transactions that wait for each other, such as an import and a save, by ending one of
  // them. That one wrote nothing, so it starts again.
  async function transaction(run: (tx: Transaction<DB>) => Promise<void>, again = 5): Promise<void> {
    try {
      await db.transaction().setIsolationLevel('read committed').execute(run);
    } catch (error) {
      const circle = typeof error === 'object' && error !== null && 'code' in error && error.code === '40P01';
      if (!circle || !again) {
        throw error;
      }
      await transaction(run, again - 1);
    }
  }

  // `table` holds the document. Its row is the queue: everybody who changes the document or its parts waits for it.
  function document<Doc extends object>(
    table: string,
    look: (tx: Transaction<DB>, id: string) => Promise<Doc | undefined>,
    key = 'id',
  ) {
    const rows = sql.table(schema + '.' + table);
    const stateNow = async (tx: Transaction<DB>, id: string, lock = sql``) =>
      (await sql<State>`
        SELECT version || '.' || live_version AS version, xmin = pg_current_xact_id_if_assigned()::xid AS written,
          live_written_by IS NOT DISTINCT FROM pg_current_xact_id_if_assigned() AS "liveWritten"
        FROM ${rows} WHERE ${sql.ref(key)} = ${id} ${lock}`.execute(tx)).rows[0];
    const at = (id: string): Place<DB, Doc> => ({
      name: `${schema}.${table}/${id}`,
      lock: (tx) => stateNow(tx, id, sql`FOR UPDATE`),
      look: (tx) => look(tx, id),
    });

    // One snapshot, so nobody ever sees old data under a new version.
    const open = (id: string): Promise<Versioned<Doc> | undefined> =>
      db.transaction().setIsolationLevel('repeatable read').setAccessMode('read only').execute(async (tx) => {
        const doc = await look(tx, id);
        const state = await stateNow(tx, id);
        const { rows: planned } = await sql<EffectStatus>`
          SELECT id, name, status FROM ${effects} WHERE document = ${table + '/' + id} ORDER BY id`.execute(tx);
        return doc && state ? { ...doc, version: state.version, effects: planned } : undefined;
      });

    // Everything under one number happens once: the change, its effect and the number itself.
    async function once<Others extends object>(
      id: string,
      saveId: string,
      request: Array<unknown>,
      others: Places<DB, Others>,
      change: (change: Change<DB, Effects, Others>, before: State | undefined, planned: ReadonlyArray<string>) => Promise<void>,
    ) {
      const print = sql`sha256(convert_to(${JSON.stringify([table, id, ...request])}::jsonb::text, 'UTF8'))`;
      const planned: Array<string> = [];
      const mine = at(id);
      // Every save locks its documents in the same order, so two saves never wait for each other.
      const order = (place: Place<DB, unknown>) => place.name.toLowerCase();
      const places = [mine, ...Object.values<Place<DB, unknown>>(others)].sort((a, b) => (order(a) < order(b) ? -1 : 1));
      await transaction(async (tx) => {
        planned.length = 0;
        // A copy of the same save waits here until the first one ends.
        const { rows: [first] } = await sql`
          INSERT INTO ${saves} (id, print) VALUES (${saveId}, ${print}) ON CONFLICT DO NOTHING RETURNING id`.execute(tx);
        if (!first) {
          const { rows: [earlier] } = await sql<{ same: boolean }>`
            SELECT print = ${print} AS same FROM ${saves} WHERE id = ${saveId}`.execute(tx);
          if (!earlier?.same) {
            throw refuse('SAVE_ID_REUSED');
          }
          return;
        }
        // The names tell the trigger in db/01-documents.sql what this save may write. The advisory locks cover documents
        // that do not exist yet, the row locks stop everybody who writes without this package.
        const names = JSON.stringify(places.map(({ name }) => name));
        await sql`SELECT set_config('documents.save', ${names}, true), pg_advisory_xact_lock(hashtextextended(lower(name), 0))
          FROM jsonb_array_elements_text(${names}::jsonb) AS name`.execute(tx);
        let before: State | undefined;
        for (const place of places) {
          const state = await place.lock(tx);
          before = place === mine ? state : before;
        }
        const shown: Shown<Others> = {};
        for (const name in others) {
          shown[name] = await others[name].look(tx);
        }
        await change({
          tx,
          others: shown,
          later: async (name, input) => {
            // The first effect has the number of the save, each further one its own. Every attempt uses the number written here.
            const number = planned.length ? crypto.randomUUID() : saveId.toLowerCase();
            planned.push(number);
            await sql`INSERT INTO ${effects} (id, document, name, input)
              VALUES (${number}, ${table + '/' + id}, ${name}, ${JSON.stringify(input)})`.execute(tx);
          },
        }, before, planned);
      });
      if (planned.length) {
        await within(ANSWER, Promise.all(planned.map((number) => start(number).then(() => running.get(number)))));
      }
      const saved = await open(id);
      if (!saved) {
        // The save succeeded, so this must not look like a document that never was. A save that removes it ends here too.
        throw refuse('GONE');
      }
      return saved;
    }

    const forgotten = () =>
      new Error(`The save wrote nothing to ${table}. Is the table it wrote to declared with documents.is_part?`);

    const writers = <Others extends object>(others: Places<DB, Others>) => ({
      // `operation` tells apart two actions with the same input. A taken id is refused, unless `accept` finds there
      // the same document sent earlier under another number. It throws when it is a different one.
      create: (
        id: string,
        saveId: string,
        operation: string,
        input: unknown,
        write: (change: Change<DB, Effects, Others>) => Promise<void>,
        accept: (existing: Doc) => void = () => {
          throw refuse('CHANGED');
        },
      ) =>
        once(id, saveId, [operation, input], others, async (change, before) => {
          const { tx } = change;
          if (before) {
            const existing = await look(tx, id);
            if (!existing) {
              throw refuse('CHANGED');
            }
            accept(existing);
            return;
          }
          await write(change);
          if (!(await stateNow(tx, id))?.written) {
            throw forgotten();
          }
        }),

      save: (
        id: string,
        { saveId, version }: Save,
        operation: string,
        input: unknown,
        write: (change: Change<DB, Effects, Others> & { readonly doc: Doc }) => Promise<void>,
      ) =>
        once(id, saveId, [operation, input, version], others, async (change, before, planned) => {
          const { tx } = change;
          const doc = await look(tx, id);
          if (!before || !doc) {
            throw refuse('NOT_FOUND');
          }
          // Two numbers and nothing else. A version that no screen could show matches no document.
          const [, seen, seenLive] = /^(\d+)\.(\d+)$/.exec(version) ?? [];
          const [now, nowLive] = before.version.split('.');
          if (seen !== now) {
            throw refuse('CHANGED');
          }
          await write({ ...change, doc });
          const after = await stateNow(tx, id);
          if (after && !after.written) {
            throw forgotten();
          }
          // Live columns may move while a person edits the rest. Only a save that writes them itself has to know their latest value.
          if (seenLive !== nowLive && after?.liveWritten !== false) {
            throw refuse('CHANGED');
          }
          // An effect or another document counts as a change, so nobody does the same again from the same screen.
          if ((planned.length || Object.keys(others).length) && after?.version === before.version) {
            await sql`UPDATE ${rows} SET version = version + 1 WHERE ${sql.ref(key)} = ${id}`.execute(tx);
          }
        }),
    });
    // A save that writes to more documents names them: orders.with({ product: products.at(id) }).save(…)
    return { open, at, with: writers, ...writers<Record<never, never>>({}) };
  }

  async function finish() {
    await retrying;
    await Promise.all(running.values());
    await client.destroy();
  }
  return {
    document,
    close: async () => {
      closing = true;
      clearInterval(timer);
      await within(CLOSE, finish());
    },
  };
}
