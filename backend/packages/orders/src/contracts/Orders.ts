export interface OrderInput {
  // The number of this save. Repeating it with the same data returns the order and writes nothing.
  readonly saveId: string;
  readonly orderId: string;
  readonly amountCents: number;
  readonly discountPct?: number;
}

export interface NoteInput {
  readonly saveId: string;
  // What the person had on the screen. A newer order refuses the note.
  readonly version: string;
  readonly orderId: string;
  readonly note: string;
}

export interface Order {
  readonly orderId: string;
  readonly amountCents: number;
  readonly note: string;
  // stuck needs a human.
  readonly invoice: 'issued' | 'waiting' | 'stuck';
  readonly version: string;
}

export type QuoteInput = Pick<OrderInput, 'amountCents' | 'discountPct'>;
export type QuoteResult = Pick<Order, 'amountCents'>;

export interface Orders {
  quote(this: void, input: QuoteInput): Promise<QuoteResult>;
  open(this: void, orderId: string): Promise<Order>;
  place(this: void, input: OrderInput): Promise<Order>;
  note(this: void, input: NoteInput): Promise<Order>;
  close(): Promise<void>;
}
