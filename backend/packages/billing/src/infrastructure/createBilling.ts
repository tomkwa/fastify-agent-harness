import { openDocuments } from '@app/documents';
import type { Options } from '@app/documents';
import type { Billing } from '../contracts/Billing.js';
import { issueInvoice } from '../operations/issue/execute.js';
import { insertInvoice, readInvoice } from '../operations/issue/postgres.js';
import type { BillingDatabase } from '../operations/issue/postgres.js';

export function createBilling(connectionString: string, options: Options): Billing {
  const documents = openDocuments<BillingDatabase>(connectionString, 'billing', {}, options);
  const invoices = documents.document('invoices', readInvoice, 'order_id');

  return {
    issue: (input) =>
      issueInvoice(input, (invoice, accept) =>
        invoices.create(invoice.orderId, input.saveId, 'issue', invoice, ({ tx }) => insertInvoice(tx, invoice), accept),
      ),
    close: () => documents.close(),
  };
}
