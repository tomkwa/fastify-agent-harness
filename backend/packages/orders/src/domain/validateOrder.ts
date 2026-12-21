import { validatePrice } from './validatePrice.js';

export function validateOrder(orderId: string, amountCents: number, discountPct: number): void {
  if (!orderId.trim()) {
    throw new TypeError('Order id is required');
  }
  // With the u flag only a lone surrogate matches, so two distinct ids never collapse into U+FFFD in storage.
  if (/[\0\uD800-\uDFFF]/u.test(orderId)) {
    throw new TypeError('Order id must be well-formed text without NUL');
  }
  validatePrice(amountCents, discountPct);
}
