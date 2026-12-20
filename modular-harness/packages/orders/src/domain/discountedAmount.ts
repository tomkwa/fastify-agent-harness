export function discountedAmount(originalAmountCents: number, discountPct: number): number {
  // Even the maximum int4 price times 100 is a safe integer. Round the payable total once.
  return Math.floor((originalAmountCents * (100 - discountPct) + 50) / 100);
}
