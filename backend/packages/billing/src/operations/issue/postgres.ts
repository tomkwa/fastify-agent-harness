import type { Kysely } from 'kysely';
import type { InvoiceInput } from '../../contracts/Billing.js';

export interface BillingDatabase {
  invoices: { order_id: string; amount_cents: number };
}

export async function recordInvoice(db: Kysely<BillingDatabase>, invoice: InvoiceInput): Promise<number> {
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
}
