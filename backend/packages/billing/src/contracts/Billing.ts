export interface InvoiceInput {
  // The number of the save that ordered this invoice. The same number never issues a second one.
  readonly saveId: string;
  readonly orderId: string;
  readonly amountCents: number;
}

export interface Billing {
  issue(input: InvoiceInput): Promise<void>;
  close(): Promise<void>;
}
