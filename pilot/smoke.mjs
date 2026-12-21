// From a built backend. Use the same entry point as pnpm dev on an available loopback port.
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
const temp = mkdtempSync(join(tmpdir(), 'dune-smoke-'));
const dev=spawn(process.execPath,['tools/db/serve.mjs'],{env:{...process.env,PORT:'0',TMPDIR:temp},stdio:['ignore','pipe','inherit']});
const exited=once(dev,'exit');
const lines=createInterface({input:dev.stdout});
const timer=setTimeout(()=>dev.kill('SIGTERM'),90000);
try {
  let base;
  for await (const line of lines) {
    base = line.match(/Listening on (http:\/\/127\.0\.0\.1:\d+)$/)?.[1];
    if (base) break;
  }
  assert.ok(base,'No local Fastify listener');
  const results=[];
  async function send(path,raw,status,expected) {
    const response=await fetch(base+path,{method:'POST',headers:{'content-type':'application/json'},
      body:raw,signal:AbortSignal.timeout(10000)});
    assert.equal(response.status,status);
    const body=await response.json();
    assert.deepEqual(body,expected);
    results.push({path,raw,status,body});
  }
  await send('/orders/quote','{"amountCents":45,"discountPct":30}',200,{amountCents:32});
  await send('/orders/quote','{"amountCents":2147483647.0000001}',400,{error:'INVALID_QUOTE'});
  const orderId='dune-smoke';
  const submitted={orderId,amountCents:45,discountPct:30};
  for(let i=0;i<2;i++){
    await send('/orders',JSON.stringify(submitted),200,{orderId,amountCents:32,status:'invoiced'});
  }
  await send('/orders',JSON.stringify({...submitted,amountCents:32,discountPct:0}),409,{error:'ORDER_CONFLICT'});
  console.log(JSON.stringify(results,null,2));
} finally {
  clearTimeout(timer);
  dev.kill('SIGTERM');
  const [code,signal]=await exited;
  // embedded-postgres installs exit-hook. Its SIGTERM shutdown sets 128 + 15.
  assert.equal(signal,null);
  assert.ok(code === 0 || code === 143, 'Unexpected shutdown code '+code);
  assert.equal(readdirSync(temp).some(p => p.startsWith('monolith-pg-')),false,'Test cluster not removed');
  rmSync(temp,{recursive:true,force:true});
}
