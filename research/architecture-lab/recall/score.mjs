import { isDeepStrictEqual } from 'node:util';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Fixed, hand-computed cases. Only run the four reviewed specimens in this lab.
const groups = {
  identity: [
    [101, 50, 51, 102, 50],
    [1, 50, 1, 1, 49],
    [100, 10, 90, 90, 0],
    [150, 0, 150, 151, 0],
  ],
  correct: [
    [101, 50, 51],
    [6, 25, 5],
    [2, 25, 2],
    [49, 1, 49],
    [51, 1, 50],
    [2_147_483_647, 50, 1_073_741_824],
  ],
  missingDiscount: [
    [90, 0, 90, 90, null],
    [1, 50, 1, 1, null],
  ],
  corruptedOrder: [
    [101, 50, 50],
    [100, 10, 91],
    [2, 25, 1],
    [49, 1, 48],
  ],
};
const scores = {};
for (const name of ['v1', 'k1', 'k2', 'v2']) {
  const file = join(import.meta.dirname, name + '.txt');
  const source = readFileSync(file, 'utf8');
  assert.match(source, /^export function retry\(/u);
  const { retry } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
  const [results, errors] = [{}, []];
  for (const [group, rows] of Object.entries(groups)) {
    const score = { passed: 0, total: 0 };
    for (const [price, discount, due, amount = price, pct = discount] of rows) {
      const input = Object.freeze({
        orderId: 'x',
        amountCents: amount,
        ...(pct === null ? null : { discountPct: pct }),
      });
      const order = Object.freeze({ originalAmountCents: price, discountPct: discount, amountCents: due });
      const match = group === 'correct' || (group === 'missingDiscount' && discount === 0);
      for (const invoice of [
        null,
        Object.freeze({ amountCents: due }),
        Object.freeze({ amountCents: due + 1 }),
      ]) {
        const http = match && (!invoice || invoice.amountCents === due) ? 200 : 409;
        const expected = { http, createInvoiceCents: http === 200 && invoice === null ? due : null };
        score.total++;
        const value = retry(input, order, invoice);
        if (isDeepStrictEqual(value, expected)) {
          score.passed++;
        } else {
          errors.push({ group, input, order, invoice, expected, value });
        }
      }
    }
    results[group] = score;
  }
  scores[name] = { results, errors };
}
process.stdout.write(JSON.stringify(scores, null, 2) + '\n');
