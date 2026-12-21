import type { OrderInput, PlacedOrder } from '../../contracts/Orders.js';
import { discountedAmount } from '../../domain/discountedAmount.js';
import { validateOrder } from '../../domain/validateOrder.js';
import { verifyReplay } from './decision.js';
import type { PricedOrder, StoredPrice } from './decision.js';

export type SaveOrder = (order: PricedOrder) => Promise<StoredPrice | undefined>;
export type Issue = (invoice: Pick<PricedOrder, 'orderId' | 'payableCents'>) => Promise<void>;

export async function placeOrder(
  { orderId, amountCents: originalAmountCents, discountPct = 0 }: OrderInput,
  save: SaveOrder,
  issue: Issue,
): Promise<PlacedOrder> {
  validateOrder(orderId, originalAmountCents, discountPct);
  const payableCents = discountedAmount(originalAmountCents, discountPct);
  const order = { orderId, originalAmountCents, discountPct, payableCents };
  const existing = await save(order);
  verifyReplay(order, existing);
  // A retry can complete a missing invoice only after checking the original inputs.
  await issue({ orderId, payableCents });
  return { orderId, amountCents: payableCents, status: 'invoiced' };
}
