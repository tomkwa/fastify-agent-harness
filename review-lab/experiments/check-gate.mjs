// Run only in a fresh disposable copy of fastify-factory-review-ts after installing dependencies.
// This driver imports the supplied probes as TypeScript under test, never in the app on disk.
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { createRequire, registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const data = JSON.parse(readFileSync(new URL('../evidence/architecture-results.json', import.meta.url)));
const selected = new URL(import.meta.url).searchParams.get('probe');
if (selected) {
  const change = data.cases.find(row=> row.id===selected);
  const ts = createRequire(resolve('package.json'))('typescript');
  const syntaxOnly = selected==='syntax';
  const file = syntaxOnly ? 'packages/orders/src/application/placeOrder.ts' : change.file;
  const from = syntaxOnly ? 'await billing.issue({ orderId, amountCents });' : change.before;
  const to = syntaxOnly ? 'await billing.issue({ amountCents, orderId });' : change.after;
  const src = readFileSync(file, 'utf8');
  assert.equal(src.split(from).length,2);
  const output = ts.transpileModule(src.replace(from,to),{compilerOptions:{
    module:ts.ModuleKind.ESNext, target:ts.ScriptTarget.ES2023, verbatimModuleSyntax:true
  }}).outputText;
  const target=pathToFileURL(resolve(file.replace('/src/','/dist/').replace(/\.ts$/,'.js'))).href;
  registerHooks({load(url,ctx,next) {
    if(url.split('?')[0]!==target) return next(url,ctx);
    return { format:'module', shortCircuit:true, source:output };
  }});
} else {
  const results=[];
  for(const id of ['baseline','C','syntax','A','D','F']) {
    const location={A:'order',D:'invoice',F:'http'}[id];
    const args=id==='baseline'?[]:['--import',import.meta.url+'?probe='+id];
    const run=spawnSync(process.execPath,[...args,'--test','tools/db/price-owner.test.mjs'],{encoding:'utf8',timeout:30000});
    assert.ifError(run.error);
    const out=run.stdout+run.stderr;
    assert.equal(run.status,location ? 1:0,out);
    if(location){
      assert.match(out,/Forward the Orders price unchanged/);
      assert.ok(out.includes(location+': 61'),out);
    }
    results.push({id,exit:run.status,observedMismatch:location??null,excerpt:out.split('\n').filter(l=>l.includes('61')||l.includes('✔ the order')).slice(0,4)});
  }
  console.log(JSON.stringify(results,null,2));
}
