import { createBilling } from '@app/billing';
import { createOrders } from '@app/orders';
import { errorCodes, fastify } from 'fastify';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { assertIntegerTokens } from './integer-json.js';
import { registerRoutes } from './routes.generated.js';

// Decoding invalid bytes as U+FFFD would let two different IDs become one. The JSON parser strips a BOM itself.
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
function decode(bytes: Buffer): string {
  try {
    return utf8.decode(bytes);
  } catch {
    throw new errorCodes.FST_ERR_CTP_INVALID_JSON_BODY();
  }
}

export function buildApi(urls: { orders: string; billing: string }): FastifyInstance {
  const api = fastify({
    exposeHeadRoutes: false,
    bodyLimit: 16 * 1024,
    ajv: { customOptions: { coerceTypes: false, removeAdditional: false, useDefaults: false } },
  });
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

  // The driver discards a disconnected idle client. Report without logging the pg error or its connection.
  const disconnected = () => {
    if (api.server.listening) {
      process.stderr.write('Idle PostgreSQL connection lost.\n');
    }
  };
  const billing = createBilling(urls.billing, disconnected);
  const orders = createOrders(urls.orders, billing, disconnected);
  api.addHook('onClose', async () => {
    await Promise.all([orders.close(), billing.close()]);
  });

  registerRoutes(api, orders);
  return api;
}
