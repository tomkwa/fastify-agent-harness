import { describe, expect, it, vi } from 'vitest';
import { issueInvoice } from '../src/operations/issue/execute.js';
import type { RecordInvoice } from '../src/operations/issue/execute.js';
import { validateInvoice } from '../src/domain/validateInvoice.js';

describe('invoice validation', () => {
  it.each([1, 2_147_483_647])('accepts boundary total %i', (cents) => {
    expect(() => validateInvoice('A', cents)).not.toThrow();
  });

  it.each([0, -5, 1.5, 2_147_483_648, Number.POSITIVE_INFINITY, Number.NaN])(
    'rejects invalid total %s',
    (cents) => {
      expect(() => validateInvoice('A', cents)).toThrow(/Invalid invoice total/);
    },
  );

  it('requires an invoice reference', () => {
    expect(() => validateInvoice('  ', 1)).toThrow(/Missing invoice reference/);
  });

  it.each(['ref-\ud800', 'ref-\udfff', '\udc00\ud800', 'bad\0id'])('rejects reference %j', (reference) => {
    expect(() => validateInvoice(reference, 1)).toThrow(TypeError);
    expect(() => validateInvoice(reference, 1)).toThrow(/well-formed/);
  });

  it.each(['ref-\u{1F600}', 'ref-\ufffd', 'ref-\ud7ff\ue000'])('accepts well-formed reference %j', (reference) => {
    expect(() => validateInvoice(reference, 1)).not.toThrow();
  });
});

describe('billing boundary', () => {
  const invoice = { orderId: 'A', amountCents: 100 };

  it('accepts an invoice already recorded at the same amount', async () => {
    const record = vi.fn<RecordInvoice>().mockImplementation(async (_invoice, accept) => {
      accept(invoice);
      return invoice;
    });
    await issueInvoice(invoice, record);
    expect(record).toHaveBeenCalledExactlyOnceWith(invoice, expect.anything());
  });

  it('refuses reuse of a reference with a different total', async () => {
    const record = vi.fn<RecordInvoice>().mockImplementation(async (_invoice, accept) => {
      accept({ ...invoice, amountCents: 101 });
      return undefined;
    });
    const conflict = issueInvoice(invoice, record);
    await expect(conflict).rejects.toThrow(/different total/);
    await expect(conflict).rejects.toMatchObject({ code: 'INVOICE_AMOUNT_CONFLICT' });
  });

  it('refuses a lone surrogate reference before recording', async () => {
    const record = vi.fn<RecordInvoice>();
    await expect(issueInvoice({ ...invoice, orderId: 'A\ud800' }, record)).rejects.toThrow(TypeError);
    expect(record).not.toHaveBeenCalled();
  });

  it('validates data even when called independently of orders', async () => {
    const record = vi.fn<RecordInvoice>();
    await expect(issueInvoice({ ...invoice, amountCents: -1 }, record)).rejects.toThrow(RangeError);
    expect(record).not.toHaveBeenCalled();
  });
});
