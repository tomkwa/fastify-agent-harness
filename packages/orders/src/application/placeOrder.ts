import type { Billing } from '@app/billing';
import type { OrderInput, PlacedOrder } from '../contracts/Orders.js';
import { validateOrder } from '../domain/validateOrder.js';

export type BillingPort = Pick<Billing, 'issue'>;
export type SaveOrder = (order: OrderInput) => Promise<void>;

export async function placeOrder(
  { orderId, amountCents }: OrderInput,
  save: SaveOrder,
  billing: BillingPort,
): Promise<PlacedOrder> {
  validateOrder(orderId, amountCents);
  await save({ orderId, amountCents });
  // Each operation is idempotent. Repeat with the same id after a partial failure.
  await billing.issue({ orderId, amountCents });
  return { orderId, amountCents, status: 'invoiced' };
}
