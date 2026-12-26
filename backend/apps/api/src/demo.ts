import { buildApi } from './app.js';

const { BILLING_DATABASE_URL, ORDERS_DATABASE_URL } = process.env;
if (!BILLING_DATABASE_URL || !ORDERS_DATABASE_URL) {
  throw new Error('Set BILLING_DATABASE_URL and ORDERS_DATABASE_URL or run pnpm demo.');
}
const api = buildApi({ orders: ORDERS_DATABASE_URL, billing: BILLING_DATABASE_URL });
try {
  const result = await api.inject({
    method: 'POST',
    url: '/orders',
    headers: { 'idempotency-key': crypto.randomUUID() },
    payload: { orderId: 'demo-001', amountCents: 12_990 },
  });
  if (result.statusCode !== 200) {
    throw new Error('POST /orders status ' + result.statusCode);
  }
  process.stdout.write(result.body + '\n');
} finally {
  await api.close();
}
