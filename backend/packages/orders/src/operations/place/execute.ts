import type { Versioned } from '@app/documents';
import type { Order, OrderInput } from '../../contracts/Orders.js';
import { discountedAmount } from '../../domain/discountedAmount.js';
import { validateOrder } from '../../domain/validateOrder.js';
import { viewOrder } from '../../domain/viewOrder.js';
import type { StoredOrder } from '../../domain/viewOrder.js';
import { verifyReplay } from './decision.js';
import type { PricedOrder, StoredPrice } from './decision.js';

export type Invoice = Pick<PricedOrder, 'orderId' | 'payableCents'>;
export type CreateOrder = (
  order: PricedOrder,
  accept: (existing: StoredPrice) => void,
) => Promise<Versioned<StoredOrder> | undefined>;

export async function placeOrder(
  { orderId, amountCents: originalAmountCents, discountPct = 0 }: OrderInput,
  create: CreateOrder,
): Promise<Order> {
  validateOrder(orderId, originalAmountCents, discountPct);
  const payableCents = discountedAmount(originalAmountCents, discountPct);
  const order = { orderId, originalAmountCents, discountPct, payableCents };
  return viewOrder(await create(order, (existing) => verifyReplay(order, existing)));
}
