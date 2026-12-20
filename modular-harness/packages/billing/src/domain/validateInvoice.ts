const MAX_INVOICE_CENTS = 2_147_483_647;

export function validateInvoice(reference: string, cents: number): void {
  if (reference.trim() === '') {
    throw new TypeError('Missing invoice reference');
  }

  if (!Number.isInteger(cents) || cents <= 0 || cents > MAX_INVOICE_CENTS) {
    throw new RangeError('Invalid invoice total');
  }
}
