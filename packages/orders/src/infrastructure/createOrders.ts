import { Kysely, PostgresDialect } from 'kysely';
import pg from 'pg';
import { placeOrder } from '../application/placeOrder.js';
import type { BillingPort, SaveOrder } from '../application/placeOrder.js';
import type { Orders } from '../contracts/Orders.js';

interface OrdersDatabase {
  orders: { id: string; amount_cents: number };
}

export function createOrders(
  connectionString: string,
  billing: BillingPort,
  onIdleError: () => void,
): Orders {
  const pool = new pg.Pool({ connectionString, max: 3 });
  pool.on('error', onIdleError);
  const client = new Kysely<OrdersDatabase>({ dialect: new PostgresDialect({ pool }) });
  const db = client.withSchema('orders');

  const save: SaveOrder = async ({ orderId, amountCents }) => {
    const inserted = await db
      .insertInto('orders')
      .values({ id: orderId, amount_cents: amountCents })
      .onConflict((conflict) => conflict.column('id').doNothing())
      .returning('id')
      .executeTakeFirst();

    if (inserted) {
      return;
    }

    const existing = await db
      .selectFrom('orders')
      .select('amount_cents')
      .where('id', '=', orderId)
      .executeTakeFirstOrThrow();

    if (existing.amount_cents !== amountCents) {
      throw Object.assign(new Error('Order id already used with a different amount'), {
        code: 'ORDER_AMOUNT_CONFLICT',
      });
    }
  };

  return {
    place: (input) => placeOrder(input, save, billing),
    close: () => client.destroy(),
  };
}
