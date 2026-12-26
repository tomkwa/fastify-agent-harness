import { beforeEach, expect, it } from 'vitest';
import { fastify } from 'fastify';
import type { FastifyInstance } from 'fastify';
import { changeHeaders, createHeaders, requireSave } from '../src/saving.js';

const handler = async () => ({});
let api: FastifyInstance;
beforeEach(() => {
  api = fastify();
  api.addHook('onRoute', requireSave);
});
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
  expect(saving('/files/*', createHeaders)).toThrow(/writes without/);
  for (const method of ['PUT', 'PATCH', 'DELETE', ['POST', 'PUT']]) {
    expect(() => api.route({ method, url: '/note', handler, schema: { headers: createHeaders } })).toThrow(/writes without/);
  }
});

it('accepts a route that writes nothing only with a reason, and every read', () => {
  expect(excused('/a', true)).toThrow(/writes without/);
  expect(excused('/b', ' ')).toThrow(/writes without/);
  expect(excused('/c', 'Only calculates')).not.toThrow();
  expect(() => api.get('/refunds', handler)).not.toThrow();
});
