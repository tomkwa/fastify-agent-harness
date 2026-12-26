import type { Orders } from '@app/orders';
import type { FastifyInstance } from 'fastify';
import { httpErrors } from '../../errors.js';
import { note, orderParams, orderReply } from '../../order.js';
import { changeHeaders, saveOf } from '../../saving.js';
import type { ChangeHeaders } from '../../saving.js';

const schema = {
  headers: changeHeaders,
  params: orderParams,
  body: { type: 'object', required: ['note'], additionalProperties: false, properties: { note } },
  response: orderReply,
};
const errorHandler = httpErrors('INVALID_NOTE');

export function registerOrdersNote(api: FastifyInstance, orders: Pick<Orders, 'note'>) {
  api.put<{ Params: { orderId: string }; Headers: ChangeHeaders; Body: { note: string } }>(
    '/orders/:orderId/note',
    { schema, errorHandler },
    async (request, reply) => {
      const order = await orders.note({ ...request.params, ...request.body, ...saveOf(request.headers) });
      return reply.code(200).send(order);
    },
  );
}
