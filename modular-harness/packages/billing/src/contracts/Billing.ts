export interface InvoiceInput {
  readonly orderId: string;
  readonly amountCents: number;
}

export interface Billing {
  issue(input: InvoiceInput): Promise<void>;
  close(): Promise<void>;
}
