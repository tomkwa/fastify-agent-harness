import type { Orders } from '@app/orders';
import type { FastifyInstance } from 'fastify';
import { httpErrors } from '../../errors.js';
import { orderId, orderReply } from '../../order.js';
import { pricing } from '../../pricing.js';
import { createHeaders } from '../../saving.js';
import type { CreateHeaders } from '../../saving.js';

type OrderBody = Omit<Parameters<Orders['place']>[0], 'saveId'>;

const schema = {
  headers: createHeaders,
  body: {
    type: 'object',
    required: ['orderId', 'amountCents'],
    additionalProperties: false,
    properties: { orderId, ...pricing },
  },
  response: orderReply,
};

const config = { exactIntegers: true };
const errorHandler = httpErrors('INVALID_ORDER', { ORDER_AMOUNT_CONFLICT: 'ORDER_CONFLICT' });

export function registerOrdersPlace(api: FastifyInstance, orders: Pick<Orders, 'place'>) {
  api.post<{ Headers: CreateHeaders; Body: OrderBody }>('/orders', { schema, errorHandler, config }, async (request, reply) => {
    const result = await orders.place({ ...request.body, saveId: request.headers['idempotency-key'] });
    return reply.code(200).send(result);
  });
}
