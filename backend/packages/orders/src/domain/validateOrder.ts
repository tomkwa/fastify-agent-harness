import { validatePrice } from './validatePrice.js';

const nulOrLoneSurrogate = /[\0\uD800-\uDFFF]/u;

export function validateOrder(orderId: string, amountCents: number, discountPct: number): void {
  if (!orderId.trim()) {
    throw new TypeError('Order id is required');
  }
  if (nulOrLoneSurrogate.test(orderId)) {
    throw new TypeError('Order id must be well-formed text without NUL');
  }
  validatePrice(amountCents, discountPct);
}
