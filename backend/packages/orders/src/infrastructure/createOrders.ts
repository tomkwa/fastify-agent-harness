import type { Billing } from '@app/billing';
import { openDocuments } from '@app/documents';
import type { Options } from '@app/documents';
import type { Orders } from '../contracts/Orders.js';
import type { OrdersDatabase } from '../contracts/OrdersDatabase.js';
import { noteOrder } from '../operations/note/execute.js';
import { writeNote } from '../operations/note/postgres.js';
import { openOrder } from '../operations/open/execute.js';
import { readOrder } from '../operations/open/postgres.js';
import { placeOrder } from '../operations/place/execute.js';
import type { Invoice } from '../operations/place/execute.js';
import { insertOrder } from '../operations/place/postgres.js';
import { quoteOrder } from '../operations/quote/execute.js';

export function createOrders(connectionString: string, billing: Pick<Billing, 'issue'>, options: Options): Orders {
  const issueInvoice = ({ orderId, payableCents }: Invoice, saveId: string) =>
    billing.issue({ saveId, orderId, amountCents: payableCents });
  const documents = openDocuments<OrdersDatabase, { issueInvoice: Invoice }>(
    connectionString,
    'orders',
    { issueInvoice },
    options,
  );
  const orders = documents.document('orders', readOrder);

  return {
    quote: (input) => quoteOrder(input),
    open: (orderId) => openOrder(orderId, orders.open),
    place: (input) =>
      placeOrder(input, (order, accept) =>
        orders.create(order.orderId, input.saveId, 'place', order, async ({ tx, later }) => {
          await insertOrder(tx, order);
          await later('issueInvoice', { orderId: order.orderId, payableCents: order.payableCents });
        }, accept),
      ),
    note: (input) =>
      noteOrder(input, (note) =>
        orders.save(input.orderId, input, 'note', note, ({ tx }) => writeNote(tx, input.orderId, note)),
      ),
    close: () => documents.close(),
  };
}
