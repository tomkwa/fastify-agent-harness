import type { Orders } from '@app/orders';
import type { FastifyInstance } from 'fastify';
import { httpErrors } from '../../errors.js';
import { pricing } from '../../pricing.js';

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
      ...pricing,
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

const config = { exactIntegers: true };
const errorHandler = httpErrors('INVALID_ORDER', {
  ORDER_AMOUNT_CONFLICT: 'ORDER_CONFLICT',
  INVOICE_AMOUNT_CONFLICT: 'ORDER_CONFLICT',
});

export function registerOrdersPlace(api: FastifyInstance, orders: Pick<Orders, 'place'>) {
  api.post<{ Body: OrderBody }>('/orders', { schema, errorHandler, config }, async (request, reply) => {
    const result = await orders.place(request.body);
    return reply.code(200).send(result);
  });
}
