// Run from the built project with Node 24. No real database URLs.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const { buildApi } = await import(pathToFileURL(resolve('apps/api/dist/app.js')));
const api = buildApi({ orders: 'postgresql://127.0.0.1:1/orders', billing: 'postgresql://127.0.0.1:1/billing' });
const prices = [...Array.from({ length: 200 }, (_, i) => i + 1), 2147483646, 2147483647];
let checked = 0;
try {
  for (const amountCents of prices) {
    for (let discountPct = 0; discountPct <= 50; discountPct++) {
      // Oracle: subtract the nearest whole-cent discount, choosing the smaller discount at a tie.
      const numerator = BigInt(amountCents) * BigInt(discountPct);
      const discount = numerator / 100n + (numerator % 100n > 50n ? 1n : 0n);
      const expected = amountCents - Number(discount);
      const payload = { amountCents, discountPct };
      const response = await api.inject({ method: 'POST', url: '/orders/quote', payload });
      assert.equal(response.statusCode, 200, JSON.stringify(payload));
      assert.deepEqual(response.json(), { amountCents: expected }, JSON.stringify(payload));
      checked++;
    }
  }
  console.log(JSON.stringify({ checked, prices: '1..200 and 2147483646..2147483647', percent: '0..50', errors: 0 }));
} finally {
  await api.close();
}
