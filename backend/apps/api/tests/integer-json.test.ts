import { expect, it, vi } from 'vitest';
import { assertIntegerTokens, exactIntegers } from '../src/integer-json.js';

// Raw spellings from pilot/raw-numbers.mjs; JSON.stringify would round several of them.
const whole = ['0', '-0', '45', '1.00', '4.50e1', '100e-2', '100E-2', '1.5e1', '1.5E+1', '0e500', '1E500', '2147483647'];
const fractional = ['0.5', '0.10', '1e-1', '1E-1', '1e-500', '1E-500', '15e-1', '1.0e-1', '1.05e1', '50.000000000000001'];

it.each(whole)('accepts the whole number %s', (token) => {
  expect(() => assertIntegerTokens(`{"a":[${token}],"b":"x.5"}`)).not.toThrow();
});

it.each(fractional)('rejects the fraction %s', (token) => {
  expect(() => assertIntegerTokens(`{"a":${token}}`)).toThrow(
    expect.objectContaining({
      message: 'Invalid numeric input',
      code: 'FST_ERR_VALIDATION',
      cause: new RangeError('Expected integer values'),
    }),
  );
});

it('ignores one leading byte-order mark like the Fastify parser', () => {
  expect(() => assertIntegerTokens('\uFEFF{"a":45}')).not.toThrow();
  expect(() => assertIntegerTokens('\uFEFF{"a":1E-500}')).toThrow(
    expect.objectContaining({ cause: new RangeError('Expected integer values') }),
  );
  expect(() => assertIntegerTokens('\uFEFF\uFEFF{"a":45}')).toThrow(expect.objectContaining({ code: 'FST_ERR_VALIDATION' }));
});

it('rejects numbers when the runtime does not expose their original spelling', () => {
  vi.spyOn(JSON, 'parse').mockImplementationOnce((_text, reviver) => Number(reviver?.call({}, 'a', 45)));
  expect(() => assertIntegerTokens('{"a":45}')).toThrow(
    expect.objectContaining({ cause: new RangeError('Expected integer values') }),
  );
});

it.each([
  [{ amountCents: { type: 'integer' }, number: { type: 'string' } }, true],
  [{ lines: { type: 'array', items: { properties: { units: { type: ['null', 'integer'] } } } } }, true],
  [{ units: { type: 'integer' }, weight: { type: 'number' } }, undefined],
  [{ note: { type: 'string' } }, undefined],
])('a body with whole numbers only is checked without asking %#', (properties, expected) => {
  const route = { method: 'POST', url: '/', handler: () => {}, schema: { body: { type: 'object', properties } }, config: { writesNothing: 'x' } };
  exactIntegers(route);
  expect(route.config).toEqual({ writesNothing: 'x', ...(expected && { exactIntegers: true }) });
});

it('a route without a schema starts as it is', () => {
  const route = { method: 'GET', url: '/', handler: () => {} };
  exactIntegers(route);
  expect(route).not.toHaveProperty('config');
});
