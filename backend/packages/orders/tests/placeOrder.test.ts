import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import { placeOrder } from '../src/operations/place/execute.js';
import type { CreateOrder, Invoice } from '../src/operations/place/execute.js';
import { discountedAmount } from '../src/domain/discountedAmount.js';
import { validateOrder } from '../src/domain/validateOrder.js';

const request = { saveId: 'save-1', orderId: 'o-1', amountCents: 150 };
// Storage that returns what it was given, like a new order whose invoice has just been issued.
const creating = () =>
  vi.fn<CreateOrder>().mockImplementation(async (order) => ({
    ...order,
    note: '',
    version: '1.0',
    effects: [{ id: request.saveId, name: 'issueInvoice', status: 'done' }],
  }));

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
    'rejects id %j before any write without HTTP validation',
    async (orderId) => {
      const create = vi.fn<CreateOrder>();
      await expect(placeOrder({ ...request, orderId }, create)).rejects.toThrow(TypeError);
      await expect(placeOrder({ ...request, orderId }, create)).rejects.toThrow(/well-formed/);
      expect(create).not.toHaveBeenCalled();
    },
  );

  it.each(['ref-\u{1F600}', 'ref-\ufffd', 'ref-\ud7ff\ue000'])('accepts well-formed id %j', (orderId) => {
    expect(() => validateOrder(orderId, 150, 0)).not.toThrow();
  });
});

describe('order coordination', () => {
  it('only accepts a calculated total for the invoice', () => {
    type Input = Parameters<typeof placeOrder>[0];
    expectTypeOf<Input>().not.toExtend<Invoice>();
    expectTypeOf<{ orderId: string; payableCents: Input['amountCents'] }>().not.toExtend<Invoice>();
    expectTypeOf<Input['amountCents']>().not.toExtend<Parameters<CreateOrder>[0]['payableCents']>();
  });

  it('accepts the same order sent again under another number', async () => {
    const existing = { orderId: 'o-1', originalAmountCents: 101, discountPct: 50, payableCents: 51, note: 'Gift' };
    const create = vi.fn<CreateOrder>().mockImplementation(async (_order, accept) => {
      accept(existing);
      return { ...existing, version: '2.0', effects: [] };
    });
    const again = placeOrder({ ...request, amountCents: 101, discountPct: 50 }, create);
    await expect(again).resolves.toMatchObject({ amountCents: 51, note: 'Gift', version: '2.0' });
  });

  it.each([
    [102, 50, 51],
    [101, 49, 51],
    [101, 50, 52],
  ])(
    'refuses a replay against a conflicting row %i/%i/%i',
    async (originalAmountCents, discountPct, payableCents) => {
      const create = vi.fn<CreateOrder>().mockImplementation(async (order, accept) => {
        accept({ originalAmountCents, discountPct, payableCents });
        return { ...order, note: '', version: '1.0', effects: [] };
      });
      const conflict = placeOrder({ ...request, amountCents: 101, discountPct: 50 }, create);
      await expect(conflict).rejects.toMatchObject({ code: 'ORDER_AMOUNT_CONFLICT' });
      await expect(conflict).rejects.toThrow(/different amount or discount/);
    },
  );

  it('stores the order once and shows what is stored', async () => {
    const create = creating();
    await expect(placeOrder(request, create)).resolves.toStrictEqual({
      orderId: request.orderId,
      amountCents: 150,
      note: '',
      invoice: 'issued',
      version: '1.0',
    });
    expect(create).toHaveBeenCalledExactlyOnceWith(
      { orderId: request.orderId, originalAmountCents: 150, discountPct: 0, payableCents: 150 },
      expect.anything(),
    );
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
      const create = creating();
      const result = await placeOrder({ ...request, amountCents: originalAmountCents, discountPct }, create);
      expect(create).toHaveBeenCalledExactlyOnceWith(
        { orderId: request.orderId, originalAmountCents, discountPct, payableCents: amountCents },
        expect.anything(),
      );
      expect(result).toMatchObject({ orderId: request.orderId, amountCents });
    },
  );

  it.each([-1, 0.1, 51, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53])(
    'rejects discount %s before any write without HTTP validation',
    async (discountPct) => {
      const create = vi.fn<CreateOrder>();
      await expect(placeOrder({ ...request, discountPct }, create)).rejects.toThrow(/discount/);
      expect(create).not.toHaveBeenCalled();
    },
  );

  it('never sends an invalid amount to storage', async () => {
    const create = vi.fn<CreateOrder>();
    await expect(placeOrder({ ...request, amountCents: 0 }, create)).rejects.toThrow(RangeError);
    expect(create).not.toHaveBeenCalled();
  });

  it('propagates a failed save', async () => {
    const create = vi.fn<CreateOrder>().mockRejectedValue(new Error('storage is down'));
    await expect(placeOrder(request, create)).rejects.toThrow('storage is down');
  });
});
