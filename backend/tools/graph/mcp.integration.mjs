import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { appendFileSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import test from 'node:test';
import { currentGraph, inputs, root, version } from './snapshot.ts';
import { modulePaths } from '../architecture/modules.ts';

const launcher = join(import.meta.dirname, 'mcp.mjs');

void test('Graphify MCP negotiates stdio, lists tools and traces the actual invoice validator', async () => {
  const server = spawn(process.execPath, [launcher], {
    stdio: ['pipe', 'pipe', 'inherit'],
    timeout: 20_000,
  });
  const done = once(server, 'close');
  const replies = createInterface({ input: server.stdout })[Symbol.asyncIterator]();

  async function request(id, method, params = {}) {
    server.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    const line = await replies.next();
    assert.equal(line.done, false, 'Graphify MCP stopped before replying');
    const reply = JSON.parse(line.value);
    assert.equal(reply.id, id);
    assert.equal(reply.error, undefined);
    assert.ok(!reply.result.isError);
    return reply.result;
  }

  try {
    const init = await request(1, 'initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'modular-harness', version: '1.0' },
    });
    assert.equal(init.serverInfo.name, 'graphify');
    assert.equal(init.serverInfo.version, version);
    assert.equal(init.protocolVersion, '2025-11-25');
    server.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
    const list = await request(2, 'tools/list');
    for (const name of ['graph_stats', 'affected', 'query_graph', 'shortest_path']) {
      assert.ok(list.tools.some((tool) => tool.name === name));
    }
    const stats = await request(3, 'tools/call', { name: 'graph_stats', arguments: {} });
    assert.match(stats.content[0].text, /Nodes: [1-9]/);
    const impact = await request(4, 'tools/call', {
      name: 'affected',
      arguments: { target: 'validateInvoice', depth: 2 },
    });
    assert.match(
      impact.content[0].text,
      /issueInvoice\(\) \[calls\] packages\/billing\/src\/operations\/issue\/execute/,
    );
    assert.match(impact.content[0].text, /issueInvoice\.test\.ts/);
    const route = await request(5, 'tools/call', {
      name: 'shortest_path',
      arguments: { source: 'POST /orders', target: 'INSERT billing.invoices', max_hops: 16 },
    });
    assert.match(
      route.content[0].text,
      /Orders\.place.*placeOrder.*Billing\.issue.*issueInvoice.*INSERT billing\.invoices/s,
    );
    // MCP query_graph caps a search at six hops. Follow the actual port found there.
    async function neighborhood(id, seed) {
      const result = await request(id, 'tools/call', {
        name: 'query_graph',
        arguments: { question: seed, seeds: [seed], depth: 6, token_budget: 2400 },
      });
      return result.content.map((item) => item.text).join(' ');
    }
    const order = await neighborhood(6, 'POST /orders');
    assert.match(order, /INSERT orders\.orders/);
    assert.match(order, /TS validateOrder/);
    const boundary = /NODE (TS Billing\.issue) \[/.exec(order)?.[1];
    assert.ok(boundary, 'Missing the invoice port in the order neighborhood.');
    const invoice = await neighborhood(7, boundary);
    assert.match(invoice, /TS validateInvoice/);
    assert.match(invoice, /INSERT billing\.invoices/);
  } finally {
    server.stdin.end();
    await done;
  }
  assert.equal(server.exitCode, 0);
});

void test('Graphify MCP rejects stale context before starting the server', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-mcp-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const graph = currentGraph();
  assert.ok('path' in graph, 'Run pnpm graph:refresh');
  symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'), 'dir');
  for (const file of [
    'tools/graph/mcp.mjs',
    'tools/flow/analyze.ts',
    'tools/flow/overlay.mjs',
    ...Object.keys(inputs().modules).map((name) => modulePaths(name).manifest),
    'apps/api/package.json',
    'tools/graph/snapshot.ts',
    'tools/architecture/modules.ts',
    'tools/architecture/modules.json',
    ...inputs().sources.keys(),
  ]) {
    const target = join(dir, file);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(root, file), target);
  }
  mkdirSync(join(dir, 'graphify-out'));
  copyFileSync(graph.path, join(dir, 'graphify-out/graph.json'));
  const source = [...inputs().sources.keys()].find((file) => file.startsWith('packages/'));
  appendFileSync(join(dir, source), '\n// Changed after extraction\n');
  const result = spawnSync(process.execPath, ['tools/graph/mcp.mjs'], {
    cwd: dir,
    encoding: 'utf8',
    timeout: 5000,
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /stale.*pnpm graph:refresh/);
  assert.equal(result.stdout, '');
});
