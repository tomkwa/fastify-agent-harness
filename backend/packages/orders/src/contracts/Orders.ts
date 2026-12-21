interface OrderAmount {
  readonly orderId: string;
  readonly amountCents: number;
}

export interface OrderInput extends OrderAmount {
  readonly discountPct?: number;
}

export interface PlacedOrder extends OrderAmount {
  readonly status: 'invoiced';
}

export type QuoteInput = Pick<OrderInput, 'amountCents' | 'discountPct'>;
export type QuoteResult = Pick<PlacedOrder, 'amountCents'>;

export interface Orders {
  quote(this: void, input: QuoteInput): Promise<QuoteResult>;
  place(this: void, input: OrderInput): Promise<PlacedOrder>;
  close(): Promise<void>;
}
