// Request format only. Orders validates the public module boundary independently.
export const pricing = {
  amountCents: { type: 'integer', minimum: 1, maximum: 2_147_483_647 },
  discountPct: { type: 'integer', minimum: 0, maximum: 50 },
};
