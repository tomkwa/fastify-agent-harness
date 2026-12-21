// Dev only. Keep the temporary cluster alive until the HTTP server closes.
import { buildApi } from '../../apps/api/dist/app.js';
import { temporaryDatabase } from './cluster.mjs';

const port = process.env.PORT ?? '3000';
if (!/^\d{1,5}$/.test(port) || Number(port) > 65_535) {
  throw new Error('PORT must be an integer from 0 to 65535.');
}
await temporaryDatabase(
  async ({ urls }) => {
    const api = buildApi(urls);
    try {
      const address = await api.listen({ host: '127.0.0.1', port: Number(port) });
      process.stdout.write('Temporary database. Listening on ' + address + '\n');
      await new Promise((resolve) => {
        process.once('SIGINT', resolve);
        process.once('SIGTERM', resolve);
      });
    } finally {
      await api.close();
    }
  },
  { releaseAdmin: true },
);
