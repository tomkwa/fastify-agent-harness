declare const payable: unique symbol;
export type Payable = number & { readonly [payable]: true };

function verifyPayable(cents: number, original: number): asserts cents is Payable {
  if (!Number.isSafeInteger(cents) || cents < 1 || cents > original) {
    throw new RangeError('Calculated total must be positive and cannot exceed its original price');
  }
}

export function discountedAmount(originalAmountCents: number, discountPct: number): Payable {
  const cents = Math.floor((originalAmountCents * (100 - discountPct) + 50) / 100);
  verifyPayable(cents, originalAmountCents);
  return cents;
}
