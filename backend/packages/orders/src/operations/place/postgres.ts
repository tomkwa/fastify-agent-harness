import type { Transaction } from 'kysely';
import type { OrdersDatabase } from '../../contracts/OrdersDatabase.js';
import type { PricedOrder } from './decision.js';

export async function insertOrder(tx: Transaction<OrdersDatabase>, order: PricedOrder): Promise<void> {
  await tx
    .insertInto('orders')
    .values({
      id: order.orderId,
      original_amount_cents: order.originalAmountCents,
      discount_pct: order.discountPct,
      amount_cents: order.payableCents,
      note: '',
    })
    .execute();
}
