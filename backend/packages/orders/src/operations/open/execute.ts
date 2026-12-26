import type { Versioned } from '@app/documents';
import type { Order } from '../../contracts/Orders.js';
import { viewOrder } from '../../domain/viewOrder.js';
import type { StoredOrder } from '../../domain/viewOrder.js';

export type OpenOrder = (orderId: string) => Promise<Versioned<StoredOrder> | undefined>;

export async function openOrder(orderId: string, open: OpenOrder): Promise<Order> {
  return viewOrder(await open(orderId));
}
