import type { QuoteInput, QuoteResult } from '../../contracts/Orders.js';
import { discountedAmount } from '../../domain/discountedAmount.js';
import { validatePrice } from '../../domain/validatePrice.js';

export async function quoteOrder({ amountCents, discountPct = 0 }: QuoteInput): Promise<QuoteResult> {
  validatePrice(amountCents, discountPct);
  return { amountCents: discountedAmount(amountCents, discountPct) };
}
