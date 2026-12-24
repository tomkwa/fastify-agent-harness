import { Kysely, PostgresDialect } from 'kysely';
import pg from 'pg';
import type { Billing } from '../contracts/Billing.js';
import { issueInvoice } from '../operations/issue/execute.js';
import type { RecordInvoice } from '../operations/issue/execute.js';
import { recordInvoice } from '../operations/issue/postgres.js';
import type { BillingDatabase } from '../operations/issue/postgres.js';

export function createBilling(connectionString: string, onIdleError: () => void): Billing {
  const pool = new pg.Pool({ connectionString, max: 3 });
  pool.on('error', onIdleError);
  // The pool listens only to idle clients. Without this, losing a connection in use would stop the process.
  pool.on('connect', (client) => client.on('error', () => {}));
  const client = new Kysely<BillingDatabase>({ dialect: new PostgresDialect({ pool }) });
  const db = client.withSchema('billing');
  const record: RecordInvoice = (invoice) => recordInvoice(db, invoice);

  return {
    issue: (input) => issueInvoice(input, record),
    close: () => client.destroy(),
  };
}
