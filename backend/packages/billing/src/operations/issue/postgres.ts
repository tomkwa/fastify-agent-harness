import type { Transaction } from 'kysely';
import type { Invoice } from './execute.js';

export interface BillingDatabase {
  invoices: { order_id: string; amount_cents: number };
}

export function readInvoice(tx: Transaction<BillingDatabase>, orderId: string): Promise<Invoice | undefined> {
  return tx
    .selectFrom('invoices')
    .where('order_id', '=', orderId)
    .select(['order_id as orderId', 'amount_cents as amountCents'])
    .executeTakeFirst();
}

export async function insertInvoice(tx: Transaction<BillingDatabase>, invoice: Invoice): Promise<void> {
  await tx
    .insertInto('invoices')
    .values({ order_id: invoice.orderId, amount_cents: invoice.amountCents })
    .execute();
}
