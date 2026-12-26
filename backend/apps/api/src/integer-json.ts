import type { RouteOptions } from 'fastify';

// JSON.parse rounds to a Number. Its Node 24 reviver also receives the original
// token, so 1e-500 stays distinguishable from zero and 100e-2 still means one.
function isWhole(token: string): boolean {
  const digits = token.replace(/e.*/i, '');
  const decimals = digits.includes('.') ? digits.length - digits.indexOf('.') - 1 : 0;
  const scale = decimals - Number(token.slice(digits.length + 1));
  return scale <= 0 || !/[1-9]/.test(digits.replace('.', '').slice(-scale));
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

const has = (type: string, body: string) => new RegExp(String.raw`"type":(\[[^\]]*)?"${type}"`).test(body);

// Every route whose body has whole numbers gets the check by itself. A body that also takes fractions cannot have it.
export function exactIntegers(route: RouteOptions): void {
  const body = JSON.stringify(route.schema?.body ?? null);
  if (has('integer', body) && !has('number', body)) {
    route.config = { ...route.config, exactIntegers: true };
  }
}
