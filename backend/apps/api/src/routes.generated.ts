import type { Orders } from '@app/orders';
import type { FastifyInstance } from 'fastify';
import { registerOrdersPlace } from './routes/orders/place.route.js';
import { registerOrdersQuote } from './routes/orders/quote.route.js';

export function registerRoutes(api: FastifyInstance, orders: Orders) {
  registerOrdersPlace(api, { place: orders.place });
  registerOrdersQuote(api, { quote: orders.quote });
}
