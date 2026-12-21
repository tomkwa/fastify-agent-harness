// From backend after build. Compare raw JSON number syntax with exact BigInt arithmetic.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const { buildApi } = await import(pathToFileURL(resolve('apps/api/dist/app.js')));
const api = buildApi({ orders: 'postgresql://127.0.0.1:1/orders', billing: 'postgresql://127.0.0.1:1/billing' });
let accepted = 0, rejected = 0;
try {
  for (const scalar of ['0','-0','1','-1','1.00','1.000000000000000001','0.01','4.5','50.0',
    '0.9999999999999999999','50.000000000000001','2147483647.0000001','214748364700','1000','2147483648']) {
    const [main,decimal=''] = scalar.split('.');
    for (const exponent of [-500,-100,-20,-3,-2,-1,0,1,2,3,7,9,20,500]) {
      const n = BigInt(main + decimal) * 10n ** BigInt(Math.max(exponent,0));
      const d = 10n ** BigInt(decimal.length + Math.max(-exponent,0));
      const source = scalar + 'E' + (exponent > 0 ? '+' : '') + exponent;
      for (const discount of [true,false]) {
        const payload = discount ? '{"amountCents":100,"discountPct":'+source+'}' : '{"amountCents":'+source+'}';
        const ok = n % d === 0n && n/d >= (discount ? 0n : 1n) && n/d <= (discount ? 50n : 2147483647n);
        const response = await api.inject({method:'POST',url:'/orders/quote',payload,
          headers:{'content-type':'application/json; charset=utf-8'}});
        assert.equal(response.statusCode,ok ? 200 : 400,payload);
        assert.deepEqual(response.json(),ok ? {amountCents:Number(discount ? 100n-n/d : n/d)} : {error:'INVALID_QUOTE'},payload);
        if(ok) accepted++; else rejected++;
      }
    }
  }
  console.log(JSON.stringify({checked:accepted+rejected,accepted,rejected,errors:0}));
} finally { await api.close(); }
