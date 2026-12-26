import type { Transaction } from 'kysely';
import type { OrdersDatabase } from '../../contracts/OrdersDatabase.js';

export async function writeNote(tx: Transaction<OrdersDatabase>, orderId: string, note: string): Promise<void> {
  await tx.updateTable('orders').set({ note }).where('id', '=', orderId).execute();
}
