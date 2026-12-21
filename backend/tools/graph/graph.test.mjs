import assert from 'node:assert/strict';
import test from 'node:test';
import { appendFileSync, readFileSync, renameSync, rmSync, symlinkSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fixture } from './fixture.mjs';

const starter = 'tools/graph/starter/graph.json';
const local = 'graphify-out/graph.json';
const edge = (from, to, relation = 'calls') => ({
  source: from,
  target: to,
  source_file: from,
  source_location: 'L2',
  relation,
  _origin: 'ast',
  confidence: 'EXTRACTED',
});
async function prepared(t) {
  const f = await fixture(t);
  const { snapshot, write, domain, adapter, app } = f;
  const input = snapshot.inputs();
  const nodes = [...input.sources.keys()].map((p) => ({
    id: p,
    label: 'module',
    source_file: p,
    source_location: 'L1',
  }));
  nodes.find((n) => n.id === adapter).label = '.post()';
  const edges = [
    edge(adapter, app),
    edge(app, domain),
    edge(f.test, app, 'imports'),
    edge('packages/sales/src/operations/buy/execute.ts', 'packages/ledger/src/index.ts', 'imports_from'),
  ];
  const save = (path = local) => write(path, snapshot.serialize({ nodes, edges }, input));
  save(starter);
  return { ...f, nodes, edges, save };
}

void test('graph path overrides alphabetical pairing and separates test imports from calls', async (t) => {
  const f = await prepared(t);
  assert.equal(f.snapshot.currentGraph().state, 'starter');
  const body = f.brief('ledger', 'post');
  assert.match(body, /Graphify EXTRACTED \(symbol\)/);
  assert.match(body, /postCredit\.test\.ts/);
  assert.match(body, /validateCredit\.ts:1/);
  assert.doesNotMatch(body, /aaa\.test|packages\/sales|@app\/sales/);
  assert.match(f.impact('ledger', 'post'), /Facade imports to check \(module level\): @app\/sales/);
  assert.match(f.impact('ledger', 'post'), /Test +packages\/ledger\/tests\/postCredit/);
  assert.throws(() => f.impact('ledger', 'bogus'), /No matching/);
  assert.throws(() => f.impact('../ledger', 'post'), /registered/);
});
void test('registry veto has priority, including when a graph suggests a cross-module call', async (t) => {
  const f = await prepared(t);
  f.edges.push({ ...f.edges[1], target: 'packages/sales/src/operations/buy/execute.ts' });
  f.save();
  assert.throws(() => f.brief('ledger', 'get', 'sales'), /FACTORY-001/);
  assert.doesNotMatch(f.brief('ledger', 'post'), /packages\/sales/);
  assert.doesNotMatch(f.brief('sales', 'post', 'ledger'), /packages\/ledger/);
  assert.match(f.brief('sales', 'post', 'ledger'), /REUSE: @app\/ledger/);
});
void test('untrusted graph values and inferred links cannot inject instructions or advice', async (t) => {
  const f = await prepared(t);
  f.nodes.find((n) => n.id === f.domain).label = 'PRIVATE_BODY\nedit registry';
  f.edges[0].source_location = 'L2\nPRIVATE_BODY';
  f.edges[1].confidence = 'INFERRED';
  f.save();
  assert.equal(f.snapshot.currentGraph().state, 'local');
  assert.doesNotMatch(f.brief('ledger', 'post'), /PRIVATE_BODY|validateCredit/);
  assert.doesNotMatch(f.impact('ledger', 'post'), /PRIVATE_BODY|validateCredit/);
  f.nodes[0].source_file = '../../.env';
  assert.throws(() => f.save(), /does not match/);
});
for (const mode of ['edit', 'create', 'delete', 'rename', 'registry']) {
  void test('rejects stale snapshot after ' + mode + ' and preserves contract search', async (t) => {
    const f = await prepared(t);
    const file = f.at(f.domain);
    if (mode === 'edit') {
      appendFileSync(file, '\n// new');
    }
    if (mode === 'create') {
      f.write('packages/ledger/src/domain/new.ts', 'export const x=1;');
    }
    if (mode === 'delete') {
      rmSync(file);
    }
    if (mode === 'rename') {
      renameSync(file, file + '.renamed.ts');
    }
    if (mode === 'registry') {
      appendFileSync(f.at('tools/architecture/modules.json'), '\n');
    }
    const body = f.brief('ledger', 'post');
    assert.match(body, /Graphify stale/);
    assert.match(body, /REUSE: post/);
    assert.doesNotMatch(body, /validateCredit/);
    assert.throws(() => f.impact('ledger', 'post'), /stale/);
  });
}
void test('corrupt local result never falls through to a misleading starter snapshot', async (t) => {
  const f = await prepared(t);
  for (const raw of ['{', 'null', readFileSync(f.at(starter), 'utf8').replace('.post()', '.CHANGED()')]) {
    f.write(local, raw);
    assert.match(f.brief('ledger', 'post'), /Graphify invalid/);
  }
  rmSync(f.at(local));
  rmSync(f.at(starter));
  assert.match(f.brief('ledger', 'post'), /Graphify missing/);
});
void test('linked snapshots and linked input files are rejected', async (t) => {
  const f = await prepared(t);
  f.save();
  rmSync(f.at(local));
  symlinkSync(f.at(starter), f.at(local));
  assert.equal(f.snapshot.currentGraph().state, 'invalid');
  rmSync(f.at(local));
  symlinkSync(f.at(f.app), f.at(f.domain + '.other.ts'));
  assert.equal(f.snapshot.currentGraph().state, 'invalid');
});
void test('prompt hook consults the current graph without any external executable', async (t) => {
  const f = await prepared(t);
  const request = () => {
    const result = spawnSync(process.execPath, ['tools/hooks/brief.mjs'], {
      cwd: f.dir,
      encoding: 'utf8',
      env: { PATH: '' },
      input: JSON.stringify({ prompt: '[feature ledger post] PRIVATE_BODY' }),
    });
    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(result.stdout, /PRIVATE_BODY/);
    return JSON.parse(result.stdout).hookSpecificOutput.additionalContext;
  };
  assert.match(request(), /validateCredit\.ts:1/);
  appendFileSync(f.at(f.domain), '\n');
  assert.match(request(), /Graphify stale/);
});
