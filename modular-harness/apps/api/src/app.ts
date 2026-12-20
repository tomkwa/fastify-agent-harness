import { createBilling } from '@app/billing';
import { createOrders } from '@app/orders';
import type { Orders } from '@app/orders';
import { fastify } from 'fastify';
import type { FastifyInstance } from 'fastify';

type OrderBody = Parameters<Orders['place']>[0];

const schema = {
  body: {
    type: 'object',
    required: ['orderId', 'amountCents'],
    additionalProperties: false,
    properties: {
      orderId: {
        type: 'string',
        maxLength: 128,
        pattern: String.raw`\S`,
        not: { pattern: String.raw`[\u0000\uD800-\uDFFF]` },
      },
      amountCents: { type: 'integer', minimum: 1, maximum: 2_147_483_647 },
      discountPct: { type: 'integer', minimum: 0, maximum: 50 },
    },
  },
  response: {
    200: {
      type: 'object',
      required: ['orderId', 'amountCents', 'status'],
      additionalProperties: false,
      properties: {
        orderId: { type: 'string' },
        amountCents: { type: 'integer' },
        status: { type: 'string', const: 'invoiced' },
      },
    },
  },
};

export function buildApi(urls: { orders: string; billing: string }): FastifyInstance {
  const api = fastify({
    bodyLimit: 16 * 1024,
    ajv: { customOptions: { coerceTypes: false, removeAdditional: false, useDefaults: false } },
  });
  api.removeContentTypeParser('text/plain');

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

  api.setErrorHandler((error, _request, reply) => {
    const code = error instanceof Error && 'code' in error ? error.code : undefined;
    switch (code) {
      case 'FST_ERR_VALIDATION':
      case 'FST_ERR_CTP_INVALID_CONTENT_LENGTH':
      case 'FST_ERR_CTP_EMPTY_JSON_BODY':
      case 'FST_ERR_CTP_INVALID_JSON_BODY':
        return reply.code(400).send({ error: 'INVALID_ORDER' });
      case 'ORDER_AMOUNT_CONFLICT':
      case 'INVOICE_AMOUNT_CONFLICT':
        return reply.code(409).send({ error: 'ORDER_CONFLICT' });
      case 'FST_ERR_CTP_BODY_TOO_LARGE':
        return reply.code(413).send({ error: 'PAYLOAD_TOO_LARGE' });
      case 'FST_ERR_CTP_INVALID_MEDIA_TYPE':
        return reply.code(415).send({ error: 'UNSUPPORTED_MEDIA_TYPE' });
      default:
        return reply.code(500).send({ error: 'INTERNAL_ERROR' });
    }
  });

  api.post<{ Body: OrderBody }>('/orders', { schema }, async (request, reply) => {
    const result = await orders.place(request.body);
    return reply.code(200).send(result);
  });

  return api;
}
