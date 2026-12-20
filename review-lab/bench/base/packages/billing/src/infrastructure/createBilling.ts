import { Kysely, PostgresDialect } from 'kysely';
import pg from 'pg';
import { issueInvoice } from '../application/issueInvoice.js';
import type { RecordInvoice } from '../application/issueInvoice.js';
import type { Billing } from '../contracts/Billing.js';

interface BillingDatabase {
  invoices: { order_id: string; amount_cents: number };
}

export function createBilling(connectionString: string, onIdleError: () => void): Billing {
  const pool = new pg.Pool({ connectionString, max: 3 });
  pool.on('error', onIdleError);
  const client = new Kysely<BillingDatabase>({ dialect: new PostgresDialect({ pool }) });
  const db = client.withSchema('billing');

  const record: RecordInvoice = async (invoice) => {
    const result = await db
      .insertInto('invoices')
      .values({ order_id: invoice.orderId, amount_cents: invoice.amountCents })
      .onConflict((conflict) => conflict.column('order_id').doNothing())
      .executeTakeFirstOrThrow();

    if (result.numInsertedOrUpdatedRows === 1n) {
      return invoice.amountCents;
    }

    const row = await db
      .selectFrom('invoices')
      .where('order_id', '=', invoice.orderId)
      .select('amount_cents')
      .executeTakeFirstOrThrow();
    return row.amount_cents;
  };

  return {
    issue: (input) => issueInvoice(input, record),
    close: () => client.destroy(),
  };
}
