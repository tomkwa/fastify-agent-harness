import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import { placeOrder } from '../src/operations/place/execute.js';
import type { Issue, SaveOrder } from '../src/operations/place/execute.js';
import { discountedAmount } from '../src/domain/discountedAmount.js';
import { validateOrder } from '../src/domain/validateOrder.js';

describe('order invariants', () => {
  it.each([1, 2_147_483_647])('accepts %i cents', (amount) => {
    expect(() => validateOrder('o-1', amount, 0)).not.toThrow();
  });

  it.each([0, -1, 1.1, 2_147_483_648, 2 ** 53, Number.NaN])('rejects %s cents', (amount) => {
    expect(() => validateOrder('o-1', amount, 0)).toThrow(/positive int4/);
  });

  it.each([
    [100, 100],
    [100, -1],
    [Number.NaN, 25],
  ])('refuses an unsafe or out-of-range calculated price from %i at %i%%', (amount, pct) => {
    expect(() => discountedAmount(amount, pct)).toThrow(/Calculated total/);
  });

  it('rejects a whitespace id', () => {
    expect(() => validateOrder('  ', 150, 0)).toThrow(/Order id is required/);
  });

  it.each(['ref-\ud800', 'ref-\udfff', '\udc00\ud800', 'bad\0id'])(
    'rejects id %j before either write without HTTP validation',
    async (orderId) => {
      const save = vi.fn<SaveOrder>();
      const issue = vi.fn<Issue>();
      await expect(placeOrder({ orderId, amountCents: 150 }, save, issue)).rejects.toThrow(TypeError);
      await expect(placeOrder({ orderId, amountCents: 150 }, save, issue)).rejects.toThrow(/well-formed/);
      expect(save).not.toHaveBeenCalled();
      expect(issue).not.toHaveBeenCalled();
    },
  );

  it.each(['ref-\u{1F600}', 'ref-\ufffd', 'ref-\ud7ff\ue000'])('accepts well-formed id %j', (orderId) => {
    expect(() => validateOrder(orderId, 150, 0)).not.toThrow();
  });
});

describe('order coordination', () => {
  const request = { orderId: 'o-1', amountCents: 150 };

  it('only accepts a calculated total at the invoice port', () => {
    type Port = Parameters<typeof placeOrder>[2];
    type Invoice = Parameters<Port>[0];
    type Input = Parameters<typeof placeOrder>[0];
    expectTypeOf<Input>().not.toExtend<Invoice>();
    expectTypeOf<{ orderId: string; payableCents: Input['amountCents'] }>().not.toExtend<Invoice>();
    expectTypeOf<Input['amountCents']>().not.toExtend<Parameters<SaveOrder>[0]['payableCents']>();
  });

  it('replays a matching row after a partial failure', async () => {
    const save = vi.fn<SaveOrder>().mockResolvedValue({
      originalAmountCents: 101,
      discountPct: 50,
      payableCents: 51,
    });
    const issue = vi.fn<Issue>().mockResolvedValue(undefined);
    const input = { orderId: request.orderId, amountCents: 101, discountPct: 50 };
    await expect(placeOrder(input, save, issue)).resolves.toEqual({
      orderId: request.orderId,
      amountCents: 51,
      status: 'invoiced',
    });
    expect(issue).toHaveBeenCalledExactlyOnceWith({ orderId: request.orderId, payableCents: 51 });
  });

  it.each([
    [102, 50, 51],
    [101, 49, 51],
    [101, 50, 52],
  ])(
    'refuses a replay against a conflicting row %i/%i/%i',
    async (originalAmountCents, discountPct, payableCents) => {
      const save = vi.fn<SaveOrder>().mockResolvedValue({ originalAmountCents, discountPct, payableCents });
      const issue = vi.fn<Issue>();
      const input = { orderId: request.orderId, amountCents: 101, discountPct: 50 };
      const conflict = placeOrder(input, save, issue);
      await expect(conflict).rejects.toMatchObject({ code: 'ORDER_AMOUNT_CONFLICT' });
      await expect(conflict).rejects.toThrow(/different amount or discount/);
      expect(issue).not.toHaveBeenCalled();
    },
  );

  it('writes before billing, then acknowledges the invoice', async () => {
    const save = vi.fn<SaveOrder>().mockResolvedValue(undefined);
    const issue = vi.fn<Issue>().mockResolvedValue(undefined);
    const order = await placeOrder(request, save, issue);

    expect(save).toHaveBeenCalledExactlyOnceWith({
      orderId: request.orderId,
      originalAmountCents: 150,
      discountPct: 0,
      payableCents: 150,
    });
    expect(save).toHaveBeenCalledBefore(issue);
    expect(issue).toHaveBeenCalledExactlyOnceWith({ orderId: request.orderId, payableCents: 150 });
    expect(order).toEqual({ ...request, status: 'invoiced' });
  });

  it.each([
    [1, 50, 1],
    // Opposite parities distinguish half-up from half-even at either discount cap.
    [2, 25, 2],
    [6, 25, 5],
    [101, 50, 51],
    [102, 49, 52],
    [100, 10, 90],
    [51, 1, 50],
    [49, 1, 49],
    [2_147_483_647, 0, 2_147_483_647],
    [2_147_483_647, 50, 1_073_741_824],
  ])(
    'charges %i cents at %i percent off as %i cents',
    async (originalAmountCents, discountPct, amountCents) => {
      const save = vi.fn<SaveOrder>().mockResolvedValue(undefined);
      const issue = vi.fn<Issue>().mockResolvedValue(undefined);
      const input = { orderId: request.orderId, amountCents: originalAmountCents, discountPct };
      const result = await placeOrder(input, save, issue);
      const total = { orderId: request.orderId, amountCents };
      expect(save).toHaveBeenCalledExactlyOnceWith({
        orderId: request.orderId,
        originalAmountCents,
        discountPct,
        payableCents: amountCents,
      });
      expect(save).toHaveBeenCalledBefore(issue);
      expect(issue).toHaveBeenCalledExactlyOnceWith({ orderId: request.orderId, payableCents: amountCents });
      expect(result).toEqual({ ...total, status: 'invoiced' });
    },
  );

  it.each([-1, 0.1, 51, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53])(
    'rejects discount %s before either write without HTTP validation',
    async (discountPct) => {
      const save = vi.fn<SaveOrder>();
      const issue = vi.fn<Issue>();
      const input = { ...request, discountPct };
      await expect(placeOrder(input, save, issue)).rejects.toThrow(/discount/);
      expect(save).not.toHaveBeenCalled();
      expect(issue).not.toHaveBeenCalled();
    },
  );

  it('never sends an invalid amount to storage or billing', async () => {
    const save = vi.fn<SaveOrder>();
    const issue = vi.fn<Issue>();

    await expect(placeOrder({ ...request, amountCents: 0 }, save, issue)).rejects.toThrow(RangeError);
    expect(save).not.toHaveBeenCalled();
    expect(issue).not.toHaveBeenCalled();
  });

  it('does not invoice a failed save', async () => {
    const save = vi.fn<SaveOrder>().mockRejectedValue(new Error('order conflict'));
    const issue = vi.fn<Issue>();

    await expect(placeOrder(request, save, issue)).rejects.toThrow('order conflict');
    expect(issue).not.toHaveBeenCalled();
  });

  it('propagates billing failures and retries with the original id', async () => {
    const save = vi.fn<SaveOrder>().mockResolvedValue(undefined);
    const issue = vi
      .fn<Issue>()
      .mockRejectedValueOnce(new Error('billing unavailable'))
      .mockResolvedValueOnce(undefined);

    await expect(placeOrder(request, save, issue)).rejects.toThrow('billing unavailable');
    await expect(placeOrder(request, save, issue)).resolves.toMatchObject({ status: 'invoiced' });
    expect(issue).toHaveBeenNthCalledWith(1, { orderId: request.orderId, payableCents: 150 });
    expect(issue).toHaveBeenNthCalledWith(2, { orderId: request.orderId, payableCents: 150 });
  });
});
