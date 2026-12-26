import type { Orders } from '@app/orders';
import type { FastifyInstance } from 'fastify';
import { httpErrors } from '../../errors.js';
import { pricing } from '../../pricing.js';

type QuoteBody = Parameters<Orders['quote']>[0];

const schema = {
  body: {
    type: 'object',
    required: ['amountCents'],
    additionalProperties: false,
    properties: pricing,
  },
  response: {
    200: {
      type: 'object',
      required: ['amountCents'],
      additionalProperties: false,
      properties: { amountCents: { type: 'integer' } },
    },
  },
};
const config = { exactIntegers: true, writesNothing: 'Only calculates the price' };
const errorHandler = httpErrors('INVALID_QUOTE');

export function registerOrdersQuote(api: FastifyInstance, orders: Pick<Orders, 'quote'>) {
  api.post<{ Body: QuoteBody }>('/orders/quote', { schema, errorHandler, config }, async (request, reply) => {
    const quote = await orders.quote(request.body);
    return reply.code(200).send(quote);
  });
}
