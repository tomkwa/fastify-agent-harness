import type { Payable } from '../../domain/discountedAmount.js';

export interface StoredPrice {
  readonly originalAmountCents: number;
  readonly discountPct: number;
  readonly payableCents: number;
}

export interface PricedOrder extends StoredPrice {
  readonly orderId: string;
  readonly payableCents: Payable;
}

export function verifyReplay(order: PricedOrder, existing: StoredPrice | undefined): void {
  if (!existing) {
    return;
  }
  if (
    existing.originalAmountCents !== order.originalAmountCents ||
    existing.discountPct !== order.discountPct ||
    existing.payableCents !== order.payableCents
  ) {
    throw Object.assign(new Error('Order id already used with a different amount or discount'), {
      code: 'ORDER_AMOUNT_CONFLICT',
    });
  }
}
