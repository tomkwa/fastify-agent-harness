import type { Versioned } from '@app/documents';
import type { NoteInput, Order } from '../../contracts/Orders.js';
import { validateNote } from '../../domain/validateNote.js';
import { viewOrder } from '../../domain/viewOrder.js';
import type { StoredOrder } from '../../domain/viewOrder.js';

export type SaveNote = (note: string) => Promise<Versioned<StoredOrder> | undefined>;

export async function noteOrder({ note }: NoteInput, save: SaveNote): Promise<Order> {
  validateNote(note);
  return viewOrder(await save(note));
}
