// Fixed synthetic populations, not an estimate of live traffic. Run from a built starter.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const built = path => pathToFileURL(resolve('packages/orders/dist/'+path)).href;
const { discountedAmount }=await import(built('domain/discountedAmount.js'));
const { placeOrder }=await import(built('application/placeOrder.js'));

const max=2147483647;
function measure(name, inputs) {
  const result={name, n:0,domainWrong:0,halfEvenWrong:0,discountFirstWrong:0,int32Wrong:0};
  for(const [a,d] of inputs) {
    const expected=Number((BigInt(a)*BigInt(100-d)+50n)/100n);
    const value=discountedAmount(a,d);
    const numerator=a*(100-d);
    const halfEven=numerator%200===50?(numerator-50)/100:Math.round(numerator/100);
    const discountFirst=a-Math.round(a*d/100);
    const int32=Math.floor(((numerator+50)|0)/100);
    result.n++;
    result.domainWrong+=Number(value!==expected);
    result.halfEvenWrong+=Number(halfEven!==expected);
    result.discountFirstWrong+=Number(discountFirst!==expected);
    result.int32Wrong+=Number(int32!==expected);
  }
  assert.equal(result.domainWrong,0);
  return result;
}
function* grid(cap, upper=false) {
  for(let n=1;n<=100;n++)for(let d=0;d<=cap;d++)yield [upper ? max-100+n:n,d];
}
function* whole() {
  for(let n=1;n<=100000;n++) yield [100*n,n%41];
}
function* tail() {
  for(let n=1;n<=100000;n++) yield [100*n-1,50];
}
// Fault injection for K07: skip issuing on duplicate. Compare against the actual use case.
async function campaign(total, forced, mutant) {
  const rows=new Set(), invoices=new Set(), failOnce=new Set();
  const stats={total,forced,mutant,reportedFailures:0,responsesWithoutInvoice:0,retries:0};
  const save=async ({orderId})=>{const inserted=!rows.has(orderId);rows.add(orderId);return {inserted}};
  const billing={async issue({orderId}){
    if(failOnce.delete(orderId)) throw Error('forced storage outage');
    invoices.add(orderId);
  }};
  const submit=async (input)=>{
    if(!mutant)return placeOrder(input,save,billing);
    const {orderId,discountPct}=input;
    const final=discountedAmount(input.amountCents,discountPct);
    const saved=await save({orderId});
    if(saved.inserted)await billing.issue({orderId,amountCents:final});
    return {orderId,amountCents:final,status:'invoiced'};
  };
  for(let i=0;i<total-forced;i++){
    const orderId='qa-'+i, input={orderId,amountCents:100,discountPct:10};
    if(i<forced)failOnce.add(orderId);
    let response;
    try{response=await submit(input)}catch(e){
      assert.equal(e.message,'forced storage outage');
      stats.reportedFailures++;
      stats.retries++;
      response=await submit(input);
    }
    assert.equal(response.status,'invoiced');
    if(!invoices.has(orderId))stats.responsesWithoutInvoice++;
  }
  assert.equal(stats.reportedFailures,forced);
  assert.equal(stats.responsesWithoutInvoice,mutant?forced:0);
  assert.equal(rows.size+stats.retries,total);
  return stats;
}
const results={
 kind:'deterministic scenarios, no production data',
 amounts:[measure('whole-unit prices, cycling 0..40 percent',whole()),
          measure('1..100 cents, 0..40 percent',grid(40)),
          measure('last 100 int4 prices, 0..40 percent',grid(40,true)),
          measure('1..100 cents, 0..50 percent',grid(50)),
          measure('all .99 endings, 50 percent',tail())],
 orders:[]
};
for(const forced of [0,5,500])for(const mutant of [false,true])results.orders.push(await campaign(100000,forced,mutant));
console.log(JSON.stringify(results,null,2));
