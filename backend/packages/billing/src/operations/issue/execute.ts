import type { InvoiceInput } from '../../contracts/Billing.js';
import { validateInvoice } from '../../domain/validateInvoice.js';

export type RecordInvoice = (invoice: InvoiceInput) => Promise<number>;

export async function issueInvoice(
  { orderId, amountCents }: InvoiceInput,
  record: RecordInvoice,
): Promise<void> {
  validateInvoice(orderId, amountCents);
  const recordedAmount = await record({ orderId, amountCents });
  if (recordedAmount !== amountCents) {
    throw Object.assign(new Error('Invoice already exists with a different total'), {
      code: 'INVOICE_AMOUNT_CONFLICT',
    });
  }
}
