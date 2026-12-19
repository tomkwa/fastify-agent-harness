const MAX_POSTGRES_INTEGER = 2_147_483_647;

export function validateOrder(orderId: string, amountCents: number): void {
  if (!orderId.trim()) {
    throw new TypeError('Order id is required');
  }

  if (!Number.isSafeInteger(amountCents) || amountCents < 1 || amountCents > MAX_POSTGRES_INTEGER) {
    throw new RangeError('Order amount must be a positive int4 in cents');
  }
}
