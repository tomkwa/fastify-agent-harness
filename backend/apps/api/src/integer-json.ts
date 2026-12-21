// JSON.parse rounds to a Number. Its Node 24 reviver also receives the original
// token, so 1e-500 stays distinguishable from zero and 100e-2 still means one.
function isWhole(token: string): boolean {
  const [mantissa = '', exponent = '0'] = token.split(/[eE]/);
  const [units = '', decimals = ''] = mantissa.split('.');
  const scale = decimals.length - Number(exponent);
  return scale <= 0 || !/[1-9]/.test((units + decimals).slice(-scale));
}

export function assertIntegerTokens(raw: string): void {
  try {
    // Match Fastify's secure-json-parse, which drops one leading byte-order mark.
    JSON.parse(raw.startsWith('\uFEFF') ? raw.slice(1) : raw, (_key: string, value: unknown, context?: { source?: string }) => {
      if (typeof value === 'number' && (!context?.source || !isWhole(context.source))) {
        throw new RangeError('Expected integer values');
      }
      return value;
    });
  } catch (error) {
    // Includes an excessively nested input that overflows the reviver stack.
    throw Object.assign(new Error('Invalid numeric input', { cause: error }), { code: 'FST_ERR_VALIDATION' });
  }
}
