import type { Transaction } from 'kysely';
import type { OrdersDatabase } from '../../contracts/OrdersDatabase.js';
import type { StoredOrder } from '../../domain/viewOrder.js';

export function readOrder(tx: Transaction<OrdersDatabase>, orderId: string): Promise<StoredOrder | undefined> {
  return tx
    .selectFrom('orders')
    .select([
      'id as orderId',
      'original_amount_cents as originalAmountCents',
      'discount_pct as discountPct',
      'amount_cents as payableCents',
      'note',
    ])
    .where('id', '=', orderId)
    .executeTakeFirst();
}
