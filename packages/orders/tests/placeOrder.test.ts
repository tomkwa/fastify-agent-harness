import { describe, expect, it, vi } from 'vitest';
import { placeOrder } from '../src/application/placeOrder.js';
import type { BillingPort, SaveOrder } from '../src/application/placeOrder.js';
import { validateOrder } from '../src/domain/validateOrder.js';

describe('order invariants', () => {
  it.each([1, 2_147_483_647])('accepts %i cents', (amount) => {
    expect(() => validateOrder('o-1', amount)).not.toThrow();
  });

  it.each([0, -1, 1.1, 2_147_483_648, Number.NaN])('rejects %s cents', (amount) => {
    expect(() => validateOrder('o-1', amount)).toThrow(/positive int4/);
  });

  it('rejects a whitespace id', () => {
    expect(() => validateOrder('  ', 150)).toThrow(/Order id is required/);
  });
});

describe('order coordination', () => {
  const request = { orderId: 'o-1', amountCents: 150 };

  it('writes before billing, then acknowledges the invoice', async () => {
    const save = vi.fn<SaveOrder>().mockResolvedValue(undefined);
    const issue = vi.fn<BillingPort['issue']>().mockResolvedValue(undefined);
    const order = await placeOrder(request, save, { issue });

    expect(save).toHaveBeenCalledExactlyOnceWith(request);
    expect(save).toHaveBeenCalledBefore(issue);
    expect(issue).toHaveBeenCalledExactlyOnceWith(request);
    expect(order).toEqual({ ...request, status: 'invoiced' });
  });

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
