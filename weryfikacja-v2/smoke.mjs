// Run with Node 24 from backend/ after pnpm build. Uses a disposable local PostgreSQL cluster.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
const server = spawn(process.execPath, ['tools/db/serve.mjs'], {
  env: { ...process.env, PORT: '0' }, stdio: ['ignore', 'pipe', 'inherit'],
});
const exit = once(server, 'exit');
const lines = createInterface({input: server.stdout});
const timer = setTimeout(() => server.kill('SIGTERM'), 60000);
try {
  const [line] = await Promise.race([once(lines, 'line'),exit]);
  const address = /http:\/\/127\.0\.0\.1:\d+$/.exec(String(line))?.[0];
  assert.ok(address, 'Local server did not start');
  async function send(path,body,status,expected) {
    const response = await fetch(address+path,{
      method:'POST',headers:{'content-type':'application/json'},body,signal:AbortSignal.timeout(8000),
    });
    const data=await response.json();
    assert.equal(response.status,status,JSON.stringify(data));
    assert.deepEqual(data,expected);
    console.log('PASS', path, body, status, JSON.stringify(data));
  }
  await send('/orders/quote','{"amountCents":45,"discountPct":30}',200,{amountCents:32});
  for (const token of ['50.000000000000001','1E-500']) {
    await send('/orders/quote','{"amountCents":101,"discountPct":'+token+'}',400,{error:'INVALID_QUOTE'});
    await send('/orders','{"orderId":"try1","amountCents":101,"discountPct":'+token+'}',400,{error:'INVALID_ORDER'});
  }
  const input='{"orderId":"try1","amountCents":101,"discountPct":50}';
  const output={orderId:'try1',amountCents:51,status:'invoiced'};
  await send('/orders/quote','\uFEFF{"amountCents":101,"discountPct":50}',200,{amountCents:51});
  await send('/orders','\uFEFF'+input,200,output);
  await send('/orders',input,200,output);
  await send('/orders',input.replace('101','102'),409,{error:'ORDER_CONFLICT'});
} finally {
  clearTimeout(timer);
  server.kill('SIGTERM');
  await exit;
  lines.close();
}
