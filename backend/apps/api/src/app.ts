import { createBilling } from '@app/billing';
import { createOrders } from '@app/orders';
import { errorCodes, fastify } from 'fastify';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { assertIntegerTokens, exactIntegers } from './integer-json.js';
import { registerRoutes } from './routes.generated.js';
import { requireSave } from './saving.js';

// Decoding invalid bytes as U+FFFD would let two different IDs become one. The JSON parser strips a BOM itself.
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
function decode(bytes: Buffer): string {
  try {
    return utf8.decode(bytes);
  } catch {
    throw new errorCodes.FST_ERR_CTP_INVALID_JSON_BODY();
  }
}

export function buildApi(urls: { orders: string; billing: string }, retryEvery = 5000): FastifyInstance {
  const api = fastify({
    exposeHeadRoutes: false,
    bodyLimit: 16 * 1024,
    // An order id has at most 128 characters and an emoji counts twice.
    routerOptions: { maxParamLength: 256 },
    ajv: { customOptions: { coerceTypes: false, removeAdditional: false, useDefaults: false } },
  });
  api.addHook('onRoute', requireSave);
  api.addHook('onRoute', exactIntegers);
  api.removeContentTypeParser('text/plain');
  const parse = api.getDefaultJsonParser('error', 'error');
  api.addContentTypeParser<Buffer>('application/json', { parseAs: 'buffer' }, async (request: FastifyRequest, bytes: Buffer) => {
    const raw = decode(bytes);
    const value = await new Promise<unknown>((resolve, reject) => {
      void parse(request, raw, (error, body: unknown) => {
        if (error) {
          reject(error);
        } else {
          resolve(body);
        }
      });
    });
    const config = request.routeOptions.config;
    if ('exactIntegers' in config && config.exactIntegers === true) {
      assertIntegerTokens(raw);
    }
    return value;
  });

  const options = {
    retryEvery,
    report: (problem: string) => {
      process.stderr.write(problem + '\n');
    },
  };
  const billing = createBilling(urls.billing, options);
  const orders = createOrders(urls.orders, billing, options);
  api.addHook('onClose', async () => {
    // Orders may still be issuing an invoice, so Billing closes after it.
    await orders.close();
    await billing.close();
  });

  registerRoutes(api, orders);
  return api;
}
