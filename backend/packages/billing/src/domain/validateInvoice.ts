const MAX_INVOICE_CENTS = 2_147_483_647;

const nulOrLoneSurrogate = /[\0\uD800-\uDFFF]/u;

export function validateInvoice(reference: string, cents: number): void {
  if (reference.trim() === '') {
    throw new TypeError('Missing invoice reference');
  }

  if (nulOrLoneSurrogate.test(reference)) {
    throw new TypeError('Invoice reference must be well-formed text without NUL');
  }

  if (!Number.isInteger(cents) || cents <= 0 || cents > MAX_INVOICE_CENTS) {
    throw new RangeError('Invalid invoice total');
  }
}
