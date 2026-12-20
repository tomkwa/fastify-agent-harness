// From a freshly extracted starter root, with this script next to that directory:
// pnpm install --frozen-lockfile && pnpm build && node ../requests.mjs 50
// For a 40% version use node ../requests.mjs 40 requests-40-result.json
// Only the starter's temporary loopback cluster and a new loopback Fastify server are used.
import { createRequire } from 'node:module';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { isDeepStrictEqual as same } from 'node:util';
const start = performance.now();
const cap = Number(process.argv[2] ?? 50);
const filename = process.argv[3] ?? 'requests-result.json';
if (![40, 50].includes(cap) || !/^[\w-]+\.json$/.test(filename)) throw Error('Expected 40|50 and optional JSON filename');
process.env.TMPDIR = fileURLToPath(new URL('.', import.meta.url));
const root = pathToFileURL(resolve('.') + '/');
const { temporaryDatabase } = await import(new URL('tools/db/cluster.mjs',root));
const { buildApi } = await import(new URL('apps/api/dist/app.js',root));
const { Client } = createRequire(new URL('package.json',root))('pg');
const MAX = 2147483647;
const width = 24;
const report = {cap, node:process.version, transport:'HTTP over TCP on loopback', maxInFlight:width, grid:{}, flows:{},
  requests:0, statuses:{}, sqlProbes:[], snapshots:[], errors:0, samples:[]};
const elapsed = t => Math.round(performance.now()-t);
const count = (object, key) => {object[key] = (object[key] ?? 0) + 1};
function check(ok, flow, test, id, actual) {
  if (ok) return;
  report.errors++;
  if (report.samples.length < 20) report.samples.push({flow,test,id,actual});
}
const range = n => Array.from({length:n}, (_,i)=>i);
const input = (orderId,amountCents,discountPct) => ({orderId,amountCents,discountPct});
// Independent oracle. Split the exact price into a whole-cent quotient and fractional remainder.
function due({amountCents,discountPct=0}) {
  const net = BigInt(amountCents) * (100n - BigInt(discountPct));
  return Number(net/100n + (net%100n >= 50n ? 1n : 0n));
}
const ledger = new Map();
function record(row,invoice=due(row)) {
  const {orderId:id,amountCents:original,discountPct:pct=0} = row;
  ledger.set(id,{id,original,pct,net:due(row),invoice});
}
const failures = {400:'INVALID_ORDER',409:'ORDER_CONFLICT',413:'PAYLOAD_TOO_LARGE',415:'UNSUPPORTED_MEDIA_TYPE',500:'INTERNAL_ERROR'};
const expected = (row,status) => status===200 ? {orderId:row.orderId,amountCents:due(row),status:'invoiced'} : {error:failures[status]};
const grouped = async (rows,fn) => {
  for (let i=0;i<rows.length;i+=width) await Promise.all(rows.slice(i,i+width).map(fn));
};
const audit = `
CREATE SCHEMA qa;
CREATE TABLE qa.events(seq bigint GENERATED ALWAYS AS IDENTITY, id text, amount integer, target text, login text);
CREATE FUNCTION qa.observe() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
 INSERT INTO qa.events(id,amount,target,login)
 SELECT COALESCE(to_jsonb(NEW)->>'id',to_jsonb(NEW)->>'order_id'),NEW.amount_cents,TG_TABLE_SCHEMA,session_user;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION qa.observe() FROM PUBLIC;
CREATE TRIGGER qa_after AFTER INSERT ON orders.orders FOR EACH ROW EXECUTE FUNCTION qa.observe();
CREATE TRIGGER qa_after AFTER INSERT ON billing.invoices FOR EACH ROW EXECUTE FUNCTION qa.observe();
`;
const legacy = [1,101,MAX].map((n,i)=>input('legacy-'+i,n));
async function seed(admin,file){
  if (file!=='migrations/orders/002-order-discount.sql') return;
  for (const row of legacy) {
    await admin.query('INSERT INTO orders.orders (id,amount_cents) VALUES($1,$2)', [row.orderId,row.amountCents]);
    await admin.query('INSERT INTO billing.invoices (order_id,amount_cents) VALUES($1,$2)', [row.orderId,row.amountCents]);
    record(row);
  }
}
async function run({admin,urls}){
  report.postgres = (await admin.query('SHOW server_version')).rows[0].server_version;
  await admin.query(audit);
  const api = buildApi(urls);
  const client = {};
  async function sqlProbe(name, role, sql, args, wanted){
    const c=client[role];
    await c.query('BEGIN');
    let state = '00000';
    try { await c.query(sql,args) } catch(err){ state = err.code ?? 'unknown' }
    finally { await c.query('ROLLBACK') }
    report.sqlProbes.push({name,role,wanted,state});
    if (wanted) check(state===wanted,'sql',name,role,state);
  }
  async function snapshot(stage, ids=null){
    const args=ids ? [ids] : [];
    const select=ids ? ' WHERE COALESCE(o.id,i.order_id)=ANY($1::text[])' : '';
    const data=(await admin.query(`SELECT COALESCE(o.id,i.order_id) AS id,o.original_amount_cents AS original,
      o.discount_pct AS pct,o.amount_cents AS net,i.amount_cents AS invoice
      FROM orders.orders o FULL OUTER JOIN billing.invoices i ON o.id=i.order_id`+select,args)).rows;
    const eventRows=(await admin.query('SELECT id,amount,target,login FROM qa.events'+
        (ids?' WHERE id=ANY($1::text[])':'')+' ORDER BY seq',args)).rows;
    const events=new Map(),byId=new Map(data.map(r=>[r.id,r]));
    for(const {id,...event} of eventRows){
      if(!events.has(id)) events.set(id,[]);
      events.get(id).push(event);
    }
    const keys=ids ?? [...new Set([...ledger.keys(), ...byId.keys(), ...events.keys()])];
    const before=report.errors;
    check(data.length===byId.size,stage,'duplicate rows');
    for (const id of keys){
      const row=ledger.get(id);
      check(same(row,byId.get(id)),stage,'persisted columns',id,byId.get(id));
      const want=[];
      if(row && !id.startsWith('legacy-')){
        want.push({target:'orders',login:'orders_app',amount:row.net});
        if(row.invoice!==null) want.push({target:'billing',login:'billing_app',amount:row.net});
      }
      check(same(want,events.get(id)??[]),stage,'insert sequence, role, amount',id,events.get(id));
    }
    report.snapshots.push({stage,idsChecked:keys.length,orders:data.filter(r=>r.original!==null).length,
      invoices:data.filter(r=>r.invoice!==null).length,auditedInserts:eventRows.length,errors:report.errors-before});
  }
  try{
    for (const name of ['orders','billing']){
      client[name]=new Client({connectionString:urls[name]});
      await client[name].connect();
    }
    const base=await api.listen({host:'127.0.0.1',port:0});
    const requestStart=performance.now();
    async function send(flow,row,type='application/json'){
      const bucket=report.flows[flow]??={requests:0,matched:0,statuses:{}};
      bucket.requests++; report.requests++;
      let status,body,json;
      try{
        const res=await fetch(base+'/orders',{method:'POST',headers:{'content-type':type},
          body:typeof row==='string'?row:JSON.stringify(row),signal:AbortSignal.timeout(15000)});
        status=res.status;
        json=/^application\/json\b/.test(res.headers.get('content-type'));
        body=await res.json();
      }catch{status='transport_or_parse_error'}
      count(bucket.statuses,status); count(report.statuses,status);
      return {row,status,verify(want) {
        const ok=status===want && json && same(body,expected(row,want));
        if(ok) bucket.matched++;
        check(ok,flow,'expected HTTP '+want+' with exact JSON',String(row?.orderId ?? '').slice(0,40),status);
      }};
    }
    async function post(flow,row,want=200,type){(await send(flow,row,type)).verify(want)}
    await snapshot('legacy_backfill',legacy.map(r=>r.orderId));
    for (const row of legacy) {
      await post('legacy_omitted',row);
      await post('legacy_zero',{...row,discountPct:0});
      await post('legacy_changed',{...row,discountPct:1},409);
    }
    await snapshot('legacy_replay');
    const invalidAmounts=[0,-1,-MAX,MAX+1,2**53,0.5,1.01,2147483646.9,'1',true,false,null,[],{},undefined];
    const invalidPcts=[-1,cap+1,51,100,2**53,0.5,cap-0.01,'1',true,false,null,[],{}];
    await grouped(invalidAmounts.map((n,i)=>input('bad-price-'+i,n,1)),r=>post('bad_price',r,400));
    await grouped([...new Set(invalidPcts)].map((p,i)=>input('bad-pct-'+i,30,p)),r=>post('bad_discount',r,400));
    for (const id of ['', ' \t\r\n', '\u0000', 'a\ud800', '\udfff', 'x'.repeat(129),'😀'.repeat(129),1,null,[],{},undefined]){
      await post('bad_id',input(id,1,1),400);
    }
    for (const row of ['{','',null,[],{},true,{...input('bad-extra',1,10),extra:1}]){
      await post('bad_body',row,400);
    }
    await post('oversize',input('a'.repeat(17000),12),413);
    for(const type of ['text/plain','application/xml']) await post('media_type',input('bad-media',12),415,type);
    await snapshot('invalid_no_new_writes');
    const gridStart=performance.now();
    for(const [flow,first] of [['low_1_to_100',1],['high_last_100_int4',MAX-99]]){
      const rows=range(cap+1).flatMap(p=>range(100).map(i=>input(flow+'-'+p+'-'+i,first+i,p)));
      const rounding={};
      report.grid[flow]={first,last:first+99,percentages:[0,cap],rounding,perDiscount:100};
      await grouped(rows,async row=>{
        const remainder=(BigInt(row.amountCents)*BigInt(100-row.discountPct))%100n;
        count(rounding,remainder===0n?'exact':remainder<50n?'belowHalf':remainder===50n?'half':'aboveHalf');
        await post(flow,row); record(row);
      });
      await snapshot(flow,rows.map(r=>r.orderId));
    }
    report.gridMs=elapsed(gridStart);
    for (const id of ['s'.repeat(128),'😀'.repeat(128),' e\u0301 ',' é ','\n ID \n']){
      const row=input(id,MAX,cap); await post('valid_id',row); record(row);
    }
    const groups=20, parallel=16;
    report.race={groupsPerScenario:groups,requestsPerGroup:parallel,competitors:{}};
    const scenarios={
      identical:[[12345,cap],[12345,cap]],
      omitted_and_zero:[[MAX,undefined],[MAX,0]],
      changed_price:[[101,10],[500,10]],
      changed_discount:[[MAX,0],[MAX,cap]],
      same_net_changed_price:[[101,40],[102,40]],
      same_net_changed_discount:[[1,0],[1,cap]],
      same_net_both_changed:[[101,10],[114,20]],
    };
    for(const [scenario,values] of Object.entries(scenarios)){
      const flow='race_'+scenario,ids=[];
      const admitted=[0,0];
      const equivalent=['identical','omitted_and_zero'].includes(scenario);
      report.race.competitors[scenario]={inputs:values.map(([amountCents,discountPct])=>({amountCents,discountPct:discountPct??'omitted',net:due({amountCents,discountPct})})),admitted:equivalent?'equivalent':admitted};
      for(let i=0;i<groups;i++){
        const id=flow+'-'+i;
        ids.push(id);
        const pair=values.map(v=>input(id,...v));
        const batch=await Promise.all(range(parallel).map(j=>send(flow,pair[(i+j)%2])));
        const winner=batch.find(r=>r.status===200)?.row;
        check(!!winner,flow,'at least one winner',id);
        const chosen=winner??pair[0];
        admitted[pair.indexOf(chosen)]++;
        for(const res of batch) res.verify(equivalent||res.row===chosen ? 200 : 409);
        record(chosen);
        await post('replay_'+scenario,chosen);
        await post('replay_'+scenario,pair[1-pair.indexOf(chosen)],equivalent?200:409);
      }
      await snapshot(flow,ids);
    }
    const partial=range(16).map(i=>input('retry-'+i,100*(i+1),10));
    const retryIds=partial.map(r=>r.orderId);
    const orderSQL='INSERT INTO orders.orders (id,original_amount_cents,discount_pct,amount_cents) VALUES ($1,$2,$3,$4)';
    const invoiceSQL='INSERT INTO billing.invoices (order_id,amount_cents) VALUES ($1,$2)';
    for(const [role,table,sql,args] of [
        ['orders','orders.orders',orderSQL,['test',100,10,90]],
        ['billing','billing.invoices',invoiceSQL,['test',90]]]){
      await admin.query('REVOKE INSERT ON '+table+' FROM '+role+'_app');
      try{
        await sqlProbe(role+'_denial',role,sql,args,'42501');
        for(let round=0;round<2;round++){
          await grouped(partial,r=>post(role+'_denied_'+round,r,500));
          if(role==='billing') partial.forEach(r=>record(r,null));
          await snapshot(role+'_denied_'+round,retryIds);
        }
      }finally{await admin.query('GRANT INSERT ON '+table+' TO '+role+'_app')}
    }
    await grouped(partial,r=>post('wrong_recovery_same_net',input(r.orderId,due(r),0),409));
    await snapshot('wrong_recovery_no_invoice',retryIds);
    for(const row of partial) {
      await Promise.all(range(16).map(()=>post('parallel_recovery',row)));
      record(row);
    }
    await snapshot('recovered_once',retryIds);
    await grouped(partial,r=>post('post_recovery_replay',r));
    await admin.query('UPDATE billing.invoices SET amount_cents=1 WHERE order_id=ANY($1::text[])',[retryIds]);
    partial.forEach(r=>record(r,1));
    await grouped(partial,r=>post('inconsistent_invoice',r,409));
    await snapshot('inconsistent_invoice_no_overwrite',retryIds);
    for(const row of partial){
      await admin.query('UPDATE billing.invoices SET amount_cents=$1 WHERE order_id=$2',[due(row),row.orderId]);
      record(row);
    }
    await snapshot('all_including_legacy_after_fixture_restore');
    report.scenariosMs=elapsed(requestStart);
    await sqlProbe('orders_read_other','orders','SELECT 1 FROM billing.invoices',[],'42501');
    await sqlProbe('billing_read_other','billing','SELECT 1 FROM orders.orders',[],'42501');
    await sqlProbe('orders_insert_other','orders',invoiceSQL,['test',90],'42501');
    await sqlProbe('billing_insert_other','billing',orderSQL,['test',100,10,90],'42501');
    await sqlProbe('orders_update','orders','UPDATE orders.orders SET amount_cents=1 WHERE id=$1',['retry-0'],'42501');
    await sqlProbe('billing_update','billing','UPDATE billing.invoices SET amount_cents=1 WHERE order_id=$1',['retry-0'],'42501');
    for(const [name,args,state] of [
      ['cap',['test',100,cap,100-cap],'00000'],
      ['above_api_cap',['test',100,cap+1,99-cap],cap===50?'23514':null],
      ['above_historical_cap',['test',100,51,49],'23514'],
      ['negative',['test',100,-1,101],'23514'],
      ['null_discount',['test',100,null,100],'23502'],
      ['zero_price',['test',0,10,90],'23514'],
      ['overflow_price',['test',MAX+1,10,90],'22003'],
      ['inconsistent_net_observation',['test',100,10,91],null],
    ]) await sqlProbe(name,'orders',orderSQL,args,state);
    await sqlProbe('zero_invoice','billing',invoiceSQL,['test',0],'23514');
    await sqlProbe('duplicate_order','orders',orderSQL,['retry-0',100,10,90],'23505');
    await sqlProbe('duplicate_invoice','billing',invoiceSQL,['retry-0',90],'23505');
  } finally{
    await api.close();
    await Promise.all(Object.values(client).map(c=>c.end()));
  }
}
try {
  await temporaryDatabase(run,{beforeMigration:seed});
  report.completed=true;
} catch(error){
  report.completed=false;
  report.failure={kind:error.name,code:error.code,line:error.stack?.match(/requests\.mjs:(\d+)/)?.[1]};
}
report.runtimeMs=elapsed(start);
report.matched=Object.values(report.flows).reduce((n,bucket)=>n+bucket.matched,0);
report.ok=report.completed && report.errors===0 && report.matched===report.requests;
await writeFile(new URL(filename,import.meta.url),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({ok:report.ok,requests:report.requests,matched:report.matched,statuses:report.statuses,
  errors:report.errors,samples:report.samples,runtimeMs:report.runtimeMs,failure:report.failure}));
if(!report.ok) process.exitCode=1;
