import type { Versioned } from '@app/documents';
import type { Order } from '../contracts/Orders.js';

export interface StoredOrder {
  readonly orderId: string;
  readonly originalAmountCents: number;
  readonly discountPct: number;
  readonly payableCents: number;
  readonly note: string;
}

export function viewOrder(found: Versioned<StoredOrder> | undefined): Order {
  if (!found) {
    throw Object.assign(new Error('Order does not exist'), { code: 'NOT_FOUND' });
  }
  const { orderId, payableCents, note, version, effects } = found;
  // Nobody is going to invoice an order without a planned invoice.
  const status = effects.find(({ name }) => name === 'issueInvoice')?.status ?? 'stuck';
  return { orderId, amountCents: payableCents, note, invoice: status === 'done' ? 'issued' : status, version };
}
