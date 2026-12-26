import type { InvoiceInput } from '../../contracts/Billing.js';
import { validateInvoice } from '../../domain/validateInvoice.js';

export type Invoice = Omit<InvoiceInput, 'saveId'>;
export type RecordInvoice = (invoice: Invoice, accept: (recorded: Invoice) => void) => Promise<Invoice | undefined>;

export async function issueInvoice(
  { orderId, amountCents }: Invoice,
  record: RecordInvoice,
): Promise<void> {
  validateInvoice(orderId, amountCents);
  await record({ orderId, amountCents }, (recorded) => {
    if (recorded.amountCents !== amountCents) {
      throw Object.assign(new Error('Invoice already exists with a different total'), {
        code: 'INVOICE_AMOUNT_CONFLICT',
      });
    }
  });
}
