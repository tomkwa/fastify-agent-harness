import type { Billing } from '@app/billing';
import { Kysely, PostgresDialect } from 'kysely';
import pg from 'pg';
import type { Orders } from '../contracts/Orders.js';
import { placeOrder } from '../operations/place/execute.js';
import type { Issue, SaveOrder } from '../operations/place/execute.js';
import { saveOrder } from '../operations/place/postgres.js';
import type { OrdersDatabase } from '../operations/place/postgres.js';
import { quoteOrder } from '../operations/quote/execute.js';

export function createOrders(
  connectionString: string,
  billing: Pick<Billing, 'issue'>,
  onIdleError: () => void,
): Orders {
  const pool = new pg.Pool({ connectionString, max: 3 });
  pool.on('error', onIdleError);
  // The pool listens only to idle clients. Without this, losing a connection in use would stop the process.
  pool.on('connect', (client) => client.on('error', () => {}));
  const client = new Kysely<OrdersDatabase>({ dialect: new PostgresDialect({ pool }) });
  const db = client.withSchema('orders');
  const save: SaveOrder = (order) => saveOrder(db, order);
  const issue: Issue = ({ orderId, payableCents }) => billing.issue({ orderId, amountCents: payableCents });

  return {
    quote: (input) => quoteOrder(input),
    place: (input) => placeOrder(input, save, issue),
    close: () => client.destroy(),
  };
}
