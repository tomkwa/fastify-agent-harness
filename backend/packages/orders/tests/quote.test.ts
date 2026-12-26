import { assert, expect, it, vi } from 'vitest';
import { createOrders } from '../src/index.js';
import { discountedAmount } from '../src/domain/discountedAmount.js';

vi.mock('../src/domain/discountedAmount.js', { spy: true });

// Keep the acceptance test executable on the original public interface before quote exists.
interface Preview {
  quote?: (input: { amountCents: number; discountPct?: number }) => Promise<{ amountCents: number }>;
  close(): Promise<void>;
}

function fixture() {
  const issue = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
  const orders: Preview = createOrders('postgresql://127.0.0.1:1/orders', { issue }, { retryEvery: 60_000, report: () => {} });
  return { orders, issue };
}

it('uses the Orders domain price once even when it differs from the usual answer', async () => {
  const { orders, issue } = fixture();
  try {
    if (!orders.quote) {
      assert.fail('Missing public Orders.quote');
    }
    const sentinel = discountedAmount(47, 0);
    const calculate = vi.mocked(discountedAmount).mockClear().mockReturnValueOnce(sentinel);
    await expect(orders.quote({ amountCents: 101, discountPct: 40 })).resolves.toStrictEqual({ amountCents: 47 });
    expect(calculate).toHaveBeenCalledExactlyOnceWith(101, 40);
    expect(issue).not.toHaveBeenCalled();
  } finally {
    await orders.close();
  }
});

it('validates preview inputs without Fastify or an invoice port', async () => {
  const { orders, issue } = fixture();
  try {
    if (!orders.quote) {
      assert.fail('Missing public Orders.quote');
    }
    for (const amountCents of [0, -1, 0.1, 2_147_483_648, 2 ** 53, Number.NaN]) {
      await expect(orders.quote({ amountCents })).rejects.toThrow(RangeError);
    }
    for (const discountPct of [-1, 51, 0.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      await expect(orders.quote({ amountCents: 100, discountPct })).rejects.toThrow(RangeError);
    }
    await expect(orders.quote({ amountCents: 99 })).resolves.toStrictEqual({ amountCents: 99 });
    await expect(orders.quote({ amountCents: 102, discountPct: 49 })).resolves.toStrictEqual({ amountCents: 52 });
    expect(issue).not.toHaveBeenCalled();
  } finally {
    await orders.close();
  }
});
