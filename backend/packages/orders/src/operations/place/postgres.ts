import type { Kysely } from 'kysely';
import type { PricedOrder, StoredPrice } from './decision.js';

export interface OrdersDatabase {
  orders: { id: string; original_amount_cents: number; discount_pct: number; amount_cents: number };
}

export async function saveOrder(
  db: Kysely<OrdersDatabase>,
  order: PricedOrder,
): Promise<StoredPrice | undefined> {
  const inserted = await db
    .insertInto('orders')
    .values({
      id: order.orderId,
      original_amount_cents: order.originalAmountCents,
      discount_pct: order.discountPct,
      amount_cents: order.payableCents,
    })
    .onConflict((conflict) => conflict.column('id').doNothing())
    .returning('id')
    .executeTakeFirst();

  if (inserted) {
    return undefined;
  }

  return db
    .selectFrom('orders')
    .select([
      'original_amount_cents as originalAmountCents',
      'discount_pct as discountPct',
      'amount_cents as payableCents',
    ])
    .where('id', '=', order.orderId)
    .executeTakeFirstOrThrow();
}
