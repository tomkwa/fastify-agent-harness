// From a built starter: node ../pilot/probes.mjs
// All intentional faults run in disposable copies with their own PostgreSQL.
import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const cwd = mkdtempSync(join(tmpdir(), 'dune-faults-'));
const read = (file) => readFileSync(join(cwd, file), 'utf8');
const write = (file, s) => writeFileSync(join(cwd, file), s);
const results = [];
function check(name, command, args, expected = 0, pattern) {
  const r = spawnSync(command, args, { cwd, encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' }, timeout: 180000 });
  const output = r.stdout + r.stderr;
  assert.ifError(r.error);
  assert.equal(r.status, expected, output.slice(-2200));
  if (pattern) assert.match(output, pattern);
  results.push({ name, exit: r.status, matched: pattern?.source });
}
function replace(file, original, substitute, run) {
  const before = read(file);
  assert.ok(before.includes(original), 'Source does not match the reviewed fixture: ' + file);
  try {
    write(file, before.replace(original, substitute));
    run();
  } finally { write(file, before); }
}
try {
  for (const f of ['apps','packages','tools','docs/features','db','package.json','pnpm-workspace.yaml',
    'pnpm-lock.yaml','tsconfig.json','tsconfig.base.json','tsconfig.tests.json']) {
    cpSync(f, join(cwd,f),{recursive:true,filter:(p)=>!/(^|[/\\])(?:node_modules|\.git|dist|\.venv)$/.test(p)});
  }
  check('pinned dependencies','pnpm',['install','--offline','--frozen-lockfile']);
  check('build','node',['--run','build']);
  const http = ['--test','tools/db/http.test.mjs'];
  const factory = 'packages/orders/src/infrastructure/createOrders.ts';
  const inject = 'quote: async (input) => { await placeOrder({ ...input, orderId: "forbidden-preview" }, save, issue); return quoteOrder(input); }';
  check('unmodified application','node',http,0,/QTE-01/);
  replace(factory, 'quote: (input) => quoteOrder(input)',inject,()=>{
    check('write compiles','node',['--run','build']);
    check('static effects fail','node',['tools/routes/check.mjs'],1,/ROUTE-002/);
    check('correct JSON but actual INSERT','node',http,1,/A successful preview changed persisted data/);
  });
  check('restore','node',['--run','build']);
  replace('apps/api/dist/routes/orders/quote.route.js','send(quote)', 'send({ amountCents: Math.round(request.body.amountCents * ((100 - (request.body.discountPct ?? 0)) / 100)) })',()=>{
    check('duplicated float calculation loses a cent','node',http,1,/amountCents: 31[\s\S]{1,60}amountCents: 32/);
  });
  replace('apps/api/dist/routes/orders/quote.route.js','send(quote)', 'send({ ...quote, amountCents: Math.round(request.body.amountCents * (100 - (request.body.discountPct ?? 0)) / 100) })',()=>{
    check('duplicate formula passes normal amounts','node',http,0,/QTE-01/);
    check('duplicate formula ignores the Orders result','node',['--test','tools/db/price-owner.test.mjs'],1,/amountCents: 61[\s\S]{1,60}amountCents: 47/);
  });
  replace('apps/api/dist/app.js','return api;', "api.register(async (scope) => {scope.get('/status',async () => ({ok:true}));}); return api;",()=>{
    check('extra plugin in compiled server','node',['tools/routes/check.mjs'],1,/Fastify registered.*GET \/status/);
  });
  replace('tools/db/http.test.mjs','QTE-02 rounds','MISSING rounds',()=>{
    check('missing case anchor','node',['tools/context/card.mjs','--check'],1,/Missing literal.*QTE-02/);
  });
  replace('apps/api/src/routes.generated.ts','{ quote: orders.quote }','orders',()=>{
    check('overbroad capability projection','node',['tools/routes/generate.mjs','--check'],1,/ROUTE-001/);
  });
  check('restored application','node',http,0,/QTE-04/);
  process.stdout.write(JSON.stringify(results,null,2)+'\n');
} finally {
  rmSync(cwd,{recursive:true,force:true});
}
