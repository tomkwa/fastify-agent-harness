export interface OrderInput {
  readonly orderId: string;
  readonly amountCents: number;
}

export interface PlacedOrder extends OrderInput {
  readonly status: 'invoiced';
}

export interface Orders {
  place(input: OrderInput): Promise<PlacedOrder>;
  close(): Promise<void>;
}
