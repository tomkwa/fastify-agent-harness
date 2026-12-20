import { describe, expect, it, vi } from 'vitest';
import { placeOrder } from '../src/application/placeOrder.js';
import type { BillingPort, SaveOrder } from '../src/application/placeOrder.js';
import { validateOrder } from '../src/domain/validateOrder.js';

describe('order invariants', () => {
  it.each([1, 2_147_483_647])('accepts %i cents', (amount) => {
    expect(() => validateOrder('o-1', amount, 0)).not.toThrow();
  });

  it.each([0, -1, 1.1, 2_147_483_648, 2 ** 53, Number.NaN])('rejects %s cents', (amount) => {
    expect(() => validateOrder('o-1', amount, 0)).toThrow(/positive int4/);
  });

  it('rejects a whitespace id', () => {
    expect(() => validateOrder('  ', 150, 0)).toThrow(/Order id is required/);
  });
});

describe('order coordination', () => {
  const request = { orderId: 'o-1', amountCents: 150 };

  it('writes before billing, then acknowledges the invoice', async () => {
    const save = vi.fn<SaveOrder>().mockResolvedValue(undefined);
    const issue = vi.fn<BillingPort['issue']>().mockResolvedValue(undefined);
    const order = await placeOrder(request, save, { issue });

    expect(save).toHaveBeenCalledExactlyOnceWith({ ...request, originalAmountCents: 150, discountPct: 0 });
    expect(save).toHaveBeenCalledBefore(issue);
    expect(issue).toHaveBeenCalledExactlyOnceWith(request);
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
  ])('charges %i cents at %i percent off as %i cents', async (originalAmountCents, discountPct, amountCents) => {
    const save = vi.fn<SaveOrder>().mockResolvedValue(undefined);
    const issue = vi.fn<BillingPort['issue']>().mockResolvedValue(undefined);
    const input = { orderId: request.orderId, amountCents: originalAmountCents, discountPct };
    const result = await placeOrder(input, save, { issue });
    const total = { orderId: request.orderId, amountCents };
    expect(save).toHaveBeenCalledExactlyOnceWith({ ...total, originalAmountCents, discountPct });
    expect(save).toHaveBeenCalledBefore(issue);
    expect(issue).toHaveBeenCalledExactlyOnceWith(total);
    expect(result).toEqual({ ...total, status: 'invoiced' });
  });

  it.each([-1, 0.1, 51, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53])(
    'rejects discount %s before either write without HTTP validation',
    async (discountPct) => {
      const save = vi.fn<SaveOrder>();
      const issue = vi.fn<BillingPort['issue']>();
      const input = { ...request, discountPct };
      await expect(placeOrder(input, save, { issue })).rejects.toThrow(/discount/);
      expect(save).not.toHaveBeenCalled();
      expect(issue).not.toHaveBeenCalled();
    },
  );

  it('never sends an invalid amount to storage or billing', async () => {
    const save = vi.fn<SaveOrder>();
    const issue = vi.fn<BillingPort['issue']>();

    await expect(placeOrder({ ...request, amountCents: 0 }, save, { issue })).rejects.toThrow(RangeError);
    expect(save).not.toHaveBeenCalled();
    expect(issue).not.toHaveBeenCalled();
  });

  it('does not invoice a failed save', async () => {
    const save = vi.fn<SaveOrder>().mockRejectedValue(new Error('order conflict'));
    const issue = vi.fn<BillingPort['issue']>();

    await expect(placeOrder(request, save, { issue })).rejects.toThrow('order conflict');
    expect(issue).not.toHaveBeenCalled();
  });

  it('propagates billing failures and retries with the original id', async () => {
    const save = vi.fn<SaveOrder>().mockResolvedValue(undefined);
    const issue = vi
      .fn<BillingPort['issue']>()
      .mockRejectedValueOnce(new Error('billing unavailable'))
      .mockResolvedValueOnce(undefined);

    await expect(placeOrder(request, save, { issue })).rejects.toThrow('billing unavailable');
    await expect(placeOrder(request, save, { issue })).resolves.toMatchObject({ status: 'invoiced' });
    expect(issue).toHaveBeenNthCalledWith(1, request);
    expect(issue).toHaveBeenNthCalledWith(2, request);
  });
});
