import { describe, expect, it, vi } from 'vitest';
import { issueInvoice } from '../src/application/issueInvoice.js';
import type { RecordInvoice } from '../src/application/issueInvoice.js';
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
});

describe('billing boundary', () => {
  const invoice = { orderId: 'A', amountCents: 100 };

  it('accepts an invoice already recorded at the same amount', async () => {
    const record = vi.fn<RecordInvoice>().mockResolvedValue(100);
    await issueInvoice(invoice, record);
    expect(record).toHaveBeenCalledExactlyOnceWith(invoice);
  });

  it('refuses reuse of a reference with a different total', async () => {
    const record = vi.fn<RecordInvoice>().mockResolvedValue(101);
    const conflict = issueInvoice(invoice, record);
    await expect(conflict).rejects.toThrow(/different total/);
    await expect(conflict).rejects.toMatchObject({ code: 'INVOICE_AMOUNT_CONFLICT' });
  });

  it('validates data even when called independently of orders', async () => {
    const record = vi.fn<RecordInvoice>();
    await expect(issueInvoice({ ...invoice, amountCents: -1 }, record)).rejects.toThrow(RangeError);
    expect(record).not.toHaveBeenCalled();
  });
});
