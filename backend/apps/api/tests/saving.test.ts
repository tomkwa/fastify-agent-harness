import { afterEach, beforeEach, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApi } from '../src/app.js';
import { changeHeaders, createHeaders } from '../src/saving.js';

const handler = async () => ({});
let api: FastifyInstance;
beforeEach(() => {
  api = buildApi({ orders: 'postgresql://127.0.0.1:1/orders', billing: 'postgresql://127.0.0.1:1/billing' });
});
afterEach(() => api.close());
const saving = (url: string, headers: object) => () => api.post(url, { schema: { headers } }, handler);
const excused = (url: string, writesNothing: unknown) => () => api.post(url, { config: { writesNothing } }, handler);

it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('does not start with a %s that forgot how to save', (method) => {
  expect(() => api.route({ method, url: '/refunds', handler })).toThrow(/\/refunds writes without createHeaders or changeHeaders/);
  // A copy may lose a header later, so only the shared schema counts.
  expect(() => api.route({ method, url: '/refunds', handler, schema: { headers: { ...changeHeaders } } })).toThrow(/writes without/);
});

it('does not start when a route in a plugin or one of several methods writes without it', async () => {
  expect(() => api.route({ method: ['GET', 'POST'], url: '/refunds', handler })).toThrow(/writes without/);
  await expect(api.register(async (scope) => {
    scope.post('/refunds', handler);
  })).rejects.toThrow(/writes without/);
});

it('requires the version on an address that names an existing document', () => {
  expect(saving('/orders/:orderId/refunds', createHeaders)).toThrow(/writes without/);
  expect(saving('/orders/:orderId/refunds', changeHeaders)).not.toThrow();
  expect(saving('/refunds', createHeaders)).not.toThrow();
  expect(saving('/settings', changeHeaders)).not.toThrow();
});

it('accepts a route that writes nothing only with a reason, and every read', () => {
  expect(excused('/a', true)).toThrow(/writes without/);
  expect(excused('/b', ' ')).toThrow(/writes without/);
  expect(excused('/c', 'Only calculates')).not.toThrow();
  expect(() => api.get('/refunds', handler)).not.toThrow();
});
