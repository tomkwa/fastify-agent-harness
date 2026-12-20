import type { Billing } from '@app/billing';
import type { OrderInput, PlacedOrder } from '../contracts/Orders.js';
import { discountedAmount } from '../domain/discountedAmount.js';
import { validateOrder } from '../domain/validateOrder.js';

export type BillingPort = Pick<Billing, 'issue'>;
export type SaveOrder = (order: {
  readonly orderId: string;
  readonly originalAmountCents: number;
  readonly discountPct: number;
  readonly amountCents: number;
}) => Promise<void>;

export async function placeOrder(
  { orderId, amountCents: originalAmountCents, discountPct = 0 }: OrderInput,
  save: SaveOrder,
  billing: BillingPort,
): Promise<PlacedOrder> {
  validateOrder(orderId, originalAmountCents, discountPct);
  const amountCents = discountedAmount(originalAmountCents, discountPct);
  await save({ orderId, originalAmountCents, discountPct, amountCents });
  // Each operation is idempotent. Repeat with the same id after a partial failure.
  await billing.issue({ orderId, amountCents });
  return { orderId, amountCents, status: 'invoiced' };
}
