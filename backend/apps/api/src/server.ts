import { buildApi } from './app.js';

const { BILLING_DATABASE_URL, ORDERS_DATABASE_URL, PORT = '3000' } = process.env;
if (!BILLING_DATABASE_URL || !ORDERS_DATABASE_URL) {
  throw new Error('Set BILLING_DATABASE_URL and ORDERS_DATABASE_URL or run pnpm dev.');
}
if (!/^\d{1,5}$/.test(PORT) || Number(PORT) > 65_535) {
  throw new Error('PORT must be an integer from 0 to 65535.');
}

const api = buildApi({ orders: ORDERS_DATABASE_URL, billing: BILLING_DATABASE_URL });
try {
  const address = await api.listen({ host: '127.0.0.1', port: Number(PORT) });
  process.stdout.write('Listening on ' + address + '\n');
  await new Promise<void>((resolve) => {
    const stop = () => resolve();
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  });
} finally {
  await api.close();
}
// A query without an answer would keep the process alive.
process.exit();
