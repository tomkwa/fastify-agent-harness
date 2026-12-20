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

export interface Orders {
  place(input: OrderInput): Promise<PlacedOrder>;
  close(): Promise<void>;
}
