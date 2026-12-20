const MAX_POSTGRES_INTEGER = 2_147_483_647;

export function validateOrder(orderId: string, amountCents: number, discountPct: number): void {
  if (!orderId.trim()) {
    throw new TypeError('Order id is required');
  }

  if (!Number.isSafeInteger(amountCents) || amountCents < 1 || amountCents > MAX_POSTGRES_INTEGER) {
    throw new RangeError('Order amount must be a positive int4 in cents');
  }

  if (!Number.isSafeInteger(discountPct) || discountPct < 0 || discountPct > 50) {
    throw new RangeError('Order discount must be a whole percentage from 0 to 50');
  }
}
