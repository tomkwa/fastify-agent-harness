import { describe, expect, it, vi } from 'vitest';
import type { StoredOrder } from '../src/domain/viewOrder.js';
import { noteOrder } from '../src/operations/note/execute.js';
import type { SaveNote } from '../src/operations/note/execute.js';
import { openOrder } from '../src/operations/open/execute.js';
import type { OpenOrder } from '../src/operations/open/execute.js';

const order: StoredOrder = { orderId: 'o-1', originalAmountCents: 101, discountPct: 50, payableCents: 51, note: 'Gift' };
const payout = { id: 'save-0', name: 'payOut', status: 'stuck' } as const;
const invoice = { id: 'save-1', name: 'issueInvoice', status: 'done' } as const;
const stored = { ...order, version: '7.120', effects: [payout, invoice] };
const shown = { orderId: 'o-1', amountCents: 51, note: 'Gift', invoice: 'issued', version: '7.120' };
const input = { saveId: 'save-2', version: '7.119', orderId: 'o-1', note: 'Gift' };

describe('open an order', () => {
  it('shows the amount due and nothing that only the server needs', async () => {
    const open = vi.fn<OpenOrder>().mockResolvedValue(stored);
    await expect(openOrder('o-1', open)).resolves.toStrictEqual(shown);
    expect(open).toHaveBeenCalledExactlyOnceWith('o-1');
  });

  it.each(['waiting', 'stuck'] as const)('says that the invoice is %s', async (status) => {
    const open = vi.fn<OpenOrder>().mockResolvedValue({ ...stored, effects: [{ ...invoice, status }] });
    await expect(openOrder('o-1', open)).resolves.toStrictEqual({ ...shown, invoice: status });
  });

  it('asks for a human when nobody planned the invoice', async () => {
    const open = vi.fn<OpenOrder>().mockResolvedValue({ ...stored, effects: [{ ...payout, status: 'done' }] });
    await expect(openOrder('o-1', open)).resolves.toMatchObject({ invoice: 'stuck' });
  });

  it('refuses an order that does not exist', async () => {
    const missing = openOrder('o-2', async () => undefined);
    await expect(missing).rejects.toThrow('Order does not exist');
    await expect(missing).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('note an order', () => {
  it.each(['', 'Gift', 'x'.repeat(500), '\u{1F600}'.repeat(500), 'a�b'])('saves note %j', async (note) => {
    const save = vi.fn<SaveNote>().mockResolvedValue({ ...stored, note });
    await expect(noteOrder({ ...input, note }, save)).resolves.toStrictEqual({ ...shown, note });
    expect(save).toHaveBeenCalledExactlyOnceWith(note);
  });

  it.each(['x'.repeat(501), 'bad\0note', 'bad\ud800', '\udc00\ud800'])('rejects note %j before any write', async (note) => {
    const save = vi.fn<SaveNote>();
    await expect(noteOrder({ ...input, note }, save)).rejects.toThrow(/well-formed text of at most 500/);
    expect(save).not.toHaveBeenCalled();
  });
});
