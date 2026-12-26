import type { Orders } from '@app/orders';
import type { FastifyInstance } from 'fastify';
import { httpErrors } from '../../errors.js';
import { orderParams, orderReply } from '../../order.js';

const schema = { params: orderParams, response: orderReply };
const errorHandler = httpErrors('INVALID_ORDER');

export function registerOrdersOpen(api: FastifyInstance, orders: Pick<Orders, 'open'>) {
  api.get<{ Params: { orderId: string } }>('/orders/:orderId', { schema, errorHandler }, async (request, reply) => {
    const order = await orders.open(request.params.orderId);
    return reply.code(200).send(order);
  });
}
