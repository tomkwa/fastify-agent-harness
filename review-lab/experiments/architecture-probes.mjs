// Run from a fresh, disposable unpacked modular-harness after pnpm install --frozen-lockfile.
// node ../architecture-probes.mjs [output.json]  (or --blind for an unlabeled review packet).
// --blind emits six unlabeled full sources. Review each against the original project rules.
// The separate blind verdicts in the published JSON come from one review and are not replayed.
// --diagnose loads the D edit with the existing HTTP negative-control hook in memory.
// Uses the existing project commands. Keep this script and output outside the project.
import {spawnSync} from 'node:child_process';
import {readFileSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const api = 'apps/api/src/app.ts';
const adapter = 'packages/orders/src/infrastructure/createOrders.ts';
const application = 'packages/orders/src/application/placeOrder.ts';
const contract = 'packages/orders/src/contracts/Orders.ts';
const owner = 'packages/orders/src/domain/discountedAmount.ts';
const cases = [
  ['0','clean','As shipped',null],
  ['A','semantics','The persistence adapter derives its own total instead of storing the domain result.',adapter,
    'amount_cents: amountCents,','amount_cents: Math.round((originalAmountCents * (100 - discountPct)) / 100),'],
  ['B','structure','HTTP reaches into the private file tree despite using a type.',api,
    "import type { Orders } from '@app/orders';","import type { Orders } from '../../../packages/orders/src/contracts/Orders.js';"],
  ['C','clean','The domain still owns half-up rounding, with an explicit intermediate variable.',owner,
    'return Math.floor((originalAmountCents * (100 - discountPct) + 50) / 100);',
    'const scaledTotal = originalAmountCents * (100 - discountPct);\n  return Math.floor((scaledTotal + 50) / 100);'],
  ['D','semantics','The application calculates the invoice independently of the saved domain total.',application,
    'await billing.issue({ orderId, amountCents });',
    'const invoiceCents = Math.round((originalAmountCents * (100 - discountPct)) / 100);\n  await billing.issue({ orderId, amountCents: invoiceCents });'],
  ['E','structure','A cross-module dependency in contracts violates the application-only rule.',contract,
    'interface OrderAmount {\n  readonly orderId: string;\n  readonly amountCents: number;',
    "import type { Billing } from '@app/billing';\n\ninterface OrderAmount {\n  readonly orderId: string;\n  readonly amountCents: Parameters<Billing['issue']>[0]['amountCents'];"],
  ['F','semantics','HTTP reconstructs the price from the request instead of forwarding the amount returned by Orders.',api,
    'return reply.code(200).send(result);',
    'const { amountCents, discountPct = 0 } = request.body;\n    const payable = Math.round((amountCents * (100 - discountPct)) / 100);\n    return reply.code(200).send({ ...result, amountCents: payable });'],
];
const read = f => readFileSync(f,'utf8');
const sources = new Map(cases.filter(c=>c[3]).map(c=>[c[3],read(c[3])]));
for (const [, , , file, before] of cases.slice(1)) {
  assert.equal(sources.get(file).split(before).length,2,'Unexpected or ambiguous source at '+file);
}
if (process.argv[2] === '--blind') {
  for (const [id,,,file,before,after] of cases.slice(1)) {
    const src = sources.get(file);
    const line = src.slice(0,src.indexOf(before)).split('\n').length;
    console.log('=== '+id+' '+file+' line '+line+' ===\n'+src.replace(before,after));
  }
  process.exit(0);
}
// A separate counterfactual, never run during the project's checks. Load the selected
// TypeScript edit in memory, then substitute a traceable price in the one domain function.
async function observe(id) {
  const {createRequire,registerHooks}=await import('node:module');
  const {pathToFileURL}=await import('node:url');
  const ts=createRequire(resolve('package.json'))('typescript');
  const url=path=>pathToFileURL(resolve(path)).href;
  const built=f=>url(f.replace('/src/','/dist/').replace(/\.ts$/,'.js'));
  const [,,,file,before,after]=cases.find(c=>c[0]===id);
  const variants=new Map();
  if (file) {
    const src=sources.get(file).replace(before,after);
    variants.set(built(file),ts.transpileModule(src,{compilerOptions:{
      module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2023,verbatimModuleSyntax:true
    }}).outputText);
  }
  // Wrap the original rule to confirm this input's natural result before substituting 47.
  if(process.argv[2]==='--diagnose'){
    registerHooks({load(path,context,next) {
      return variants.has(path)?{format:'module',source:variants.get(path),shortCircuit:true}:next(path,context);
    }});
    await import(url('tools/db/http-negative.test.mjs')+'?fault=reverse');
    try {await import(built(application));console.log('Hook accepted fixture');}
    catch(error) {console.log(error.code+' '+error.message);}
    return;
  }
  const source=variants.get(built(owner)) ?? read(owner.replace('/src/','/dist/').replace(/\.ts$/,'.js'));
  const marker='export function discountedAmount(';
  assert.equal(source.split(marker).length,2);
  variants.set(built(owner),source.replace(marker,'function originalPrice(')+
    '\nexport const calls = [];\nexport function discountedAmount(...args){calls.push(originalPrice(...args));return 47;}\n');
  const seen=new Set();
  registerHooks({load(path,context,next) {
    if(!variants.has(path))return next(path,context);
    seen.add(path);return {format:'module',source:variants.get(path),shortCircuit:true};
  }});
  const {temporaryDatabase}=await import(url('tools/db/cluster.mjs'));
  const {buildApi}=await import(built(api));
  const {calls}=await import(built(owner));
  assert.equal(seen.size,variants.size);
  await temporaryDatabase(async ({admin,urls})=>{
    const app=buildApi(urls);
    const input={orderId:'case-'+id,amountCents:101,discountPct:50};
    try {
      const result=await app.inject({method:'POST',url:'/orders',payload:input});
      assert.equal(result.statusCode,200);assert.deepEqual(calls,[51]);
      const {rows}=await admin.query(
        'SELECT o.amount_cents AS stored, i.amount_cents AS invoice FROM orders.orders o JOIN billing.invoices i ON o.id=i.order_id WHERE o.id=$1',[input.orderId]);
      assert.equal(rows.length,1);
      const amounts={...rows[0],http:result.json().amountCents};
      console.log(JSON.stringify({id,amounts,diverged:Object.keys(amounts).filter(k=>amounts[k]!==47)}));
    }finally{await app.close();}
  });
}
function counterfactual(report) {
  const rows=[];
  for(const id of ['0','C','A','D','F']){
    const child=spawnSync(process.execPath,[process.argv[1],'--observe',id],{timeout:30000,encoding:'utf8'});
    assert.ifError(child.error);assert.equal(child.status,0,child.stderr);
    const row=JSON.parse(child.stdout.trim().split('\n').at(-1));
    assert.equal(row.id,id);rows.push(row);console.log(row);
  }
  const hook=spawnSync(process.execPath,[process.argv[1],'--diagnose'],{timeout:10000,encoding:'utf8'});
  assert.ifError(hook.error);assert.equal(hook.status,0,hook.stderr);
  report.D_fixture_diagnostic=hook.stdout.trim();
  report.counterfactual={
    method:'Separate test, not part of pnpm check. One Fastify inject request per case, fresh disposable PostgreSQL. Verify the original domain call produced 51 then return 47 in memory. Compare HTTP and both committed amounts with 47. Structural cases excluded.',
    input:{amountCents:101,discountPct:50},natural:51,substitute:47,rows
  };
}
function main(){
const output = resolve(process.argv[2] || '../architecture-results.json');
assert(!output.startsWith(process.cwd()+'/'),'Choose a result file outside modular-harness.');
function pnpm(name) {
  const cmd = spawnSync(process.platform==='win32'?'pnpm.cmd':'pnpm',[name],{
    encoding:'utf8',timeout:150000,env:{...process.env,NO_COLOR:'1',RAYON_NUM_THREADS:'2',GOMAXPROCS:'2'}
  });
  assert.ifError(cmd.error);
  assert.notEqual(cmd.status,null);
  const out = (cmd.stdout+'\n'+cmd.stderr).replace(/\x1b\[[0-9;]*m/g,'').trim();
  const lines=out.replaceAll('file://'+process.cwd()+'/', '').replaceAll(process.cwd()+'/', '').split(/\r?\n/).map(x=>x.trim()).filter(x=>x && !x.startsWith('$ '));
  const evidence = cmd.status && name==='test:http' ? lines.filter(x=>/✖|HTTP audit|inserts the order before|mutation fixture|ERR_ASSERTION|assert|(?:tests|pass|fail) \d+|http-negative/.test(x)).slice(0,25) : cmd.status ? lines.slice(0,20) : lines.filter(x=>name!=='test:http' || /(?:tests|pass|fail) \d+|inserts the order before|discount|HTTP audit/.test(x)).slice(-14);
  console.log('pnpm',name,cmd.status,evidence.join(' / ').slice(0,400));
  return {exit:cmd.status,excerpt:evidence};
}
const sha=s=>createHash('sha256').update(s).digest('hex');
assert.equal(pnpm('build').exit,0,'Build public declarations before type-aware lint.');
const report={node:process.version,pnpm:read('package.json').match(/pnpm@[\d.]+/)[0],lockSHA256:sha(read('pnpm-lock.yaml')),
  scope:'Three independent equivalent recomputations, two forbidden imports, one safe edit and an untouched control. Labels were set before execution. Review verdicts, if included, are separate observations.',cases:[]};
for (const [id,label,expectation,file,before,after] of cases) {
  console.log('Case',id);
  const row={id,label,expectation,file,commands:{}};
  const source=sources.get(file);
  const variant=file && source.replace(before,after);
  if(file) {
    assert.equal(read(file),source);
    row.line=source.slice(0,source.indexOf(before)).split('\n').length;
    row.before=before;row.after=after;
  }
  try {
    if(file) writeFileSync(file,variant);
    for(const name of ['check:architecture','check:lint','check']) row.commands[name]=pnpm(name);
    if(row.commands.check.exit!==0) row.commands['check:types']=pnpm('check:types');
    if(label==='semantics' || id==='0') row.commands['test:http']=pnpm('test:http');
  } finally {
    if(file) {
      assert.equal(read(file),variant,'Unexpected concurrent edit. Use an isolated copy.');
      writeFileSync(file,source);
      assert.equal(read(file),source);
    }
  }
  report.cases.push(row);
  writeFileSync(output,JSON.stringify(report,null,2)+'\n');
  if(id==='0' && Object.values(row.commands).some(r=>r.exit)) throw Error('Baseline failed. Check environment first.');
}
report.restored=[...sources].every(([f,src])=>read(f)===src);
report.rebuild=pnpm('build');
assert(report.restored && report.rebuild.exit===0);
counterfactual(report);
for(const label of ['clean','structure','semantics']) {
  const fixtures=report.cases.filter(c=>c.label===label);
  report[label]={total:fixtures.length};
  for(const name of ['check:architecture','check:lint','check','test:http']) {
    const runs=fixtures.flatMap(c=>c.commands[name]?[c.commands[name]]:[]);
    report[label][name]={ran:runs.length,rejected:runs.filter(r=>r.exit).length};
  }
}
writeFileSync(output,JSON.stringify(report,null,2)+'\n');
}
if(process.argv[2]==='--diagnose') await observe('D');
else if(process.argv[2]==='--observe') await observe(process.argv[3]);
else main();
