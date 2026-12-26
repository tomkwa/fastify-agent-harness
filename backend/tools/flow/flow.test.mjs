import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { root } from '../graph/snapshot.ts';
import { readModules } from '../architecture/modules.ts';
import { report, render } from './report.ts';

void test('fresh checker ties both contracts to instantiated factories and follows both injected persistence callbacks', () => {
  const flow = report('POST', '/orders');
  assert.deepEqual(flow.problems, []);
  const route = flow.steps[0];
  assert.match(route.at, /^apps\/api\/src\/routes\/orders\/place\.route\.ts:\d+$/);
  assert.equal(route.registrations.length, 2);
  assert.match(route.registrations[0], /^apps\/api\/src\/app\.ts:\d+$/);
  assert.match(route.registrations[1], /^apps\/api\/src\/routes\.generated\.ts:\d+$/);
  const labels = flow.steps.map((s) => s.label);
  for (const [label, caller] of [
    ['Orders.place', 'POST /orders'],
    ['placeOrder', 'Orders.place'],
    ['validateOrder', 'placeOrder'],
    ['validatePrice', 'validateOrder'],
    ['discountedAmount', 'placeOrder'],
    ['verifyPayable', 'discountedAmount'],
    ['save', 'placeOrder'],
    ['saveOrder', 'save'],
    ['INSERT orders.orders', 'saveOrder'],
    ['SELECT orders.orders', 'saveOrder'],
    ['verifyReplay', 'placeOrder'],
    ['issue', 'placeOrder'],
    ['Billing.issue', 'issue'],
    ['issueInvoice', 'Billing.issue'],
    ['validateInvoice', 'issueInvoice'],
    ['record', 'issueInvoice'],
    ['recordInvoice', 'record'],
    ['INSERT billing.invoices', 'recordInvoice'],
    ['SELECT billing.invoices', 'recordInvoice'],
  ]) {
    const step = flow.steps.find((s) => s.label === label);
    assert.ok(step, label);
    assert.equal(labels[step.parent], caller, label);
    if (step.kind === 'port') {
      assert.ok(step.contract.includes('/contracts/'));
      assert.ok(step.target.includes('/infrastructure/' + step.factory + '.ts:'));
      assert.match(step.wiring, /^apps\/api\/src\/app\.ts:\d+$/);
    }
  }
  assert.ok(labels.indexOf('INSERT orders.orders') < labels.indexOf('Billing.issue'));
  assert.ok(render(flow).length <= 5200);
});
for (const config of ['.codex/hooks.json', '.claude/settings.json']) {
  void test(
    config + ' injects the route, both ports, both writes and the HTTP test, without the prompt body',
    () => {
      const command = JSON.parse(readFileSync(join(root, config), 'utf8')).hooks.UserPromptSubmit[0].hooks[0]
        .command;
      const run = spawnSync('sh', ['-c', command], {
        cwd: root,
        env: { ...process.env, CLAUDE_PROJECT_DIR: root },
        encoding: 'utf8',
        timeout: 12_000,
        input: JSON.stringify({ prompt: '[flow POST /orders] PRIVATE_BODY' }),
      });
      assert.ifError(run.error);
      assert.equal(run.status, 0, run.stderr);
      const output = JSON.parse(run.stdout).hookSpecificOutput;
      assert.equal(output.hookEventName, 'UserPromptSubmit');
      assert.doesNotMatch(
        output.additionalContext,
        /[ \t]+$/m,
        'Do not write trailing whitespace in CONTEXT.md',
      );
      assert.match(
        output.additionalContext,
        /POST \/orders.*Orders\.place.*placeOrder.*INSERT orders\.orders.*Billing\.issue.*issueInvoice.*INSERT billing\.invoices/s,
      );
      assert.match(output.additionalContext, /pnpm test:http/);
      assert.doesNotMatch(run.stdout + run.stderr, /PRIVATE_BODY|postgresql:\/\//);
    },
  );
}

function copy(t) {
  const dir = mkdtempSync(join(tmpdir(), 'typescript-flow-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const path of [
    'apps',
    'packages',
    'tools/flow',
    'tools/graph',
    'tools/architecture/modules.json',
    'tools/architecture/modules.ts',
    'package.json',
  ]) {
    cpSync(join(root, path), join(dir, path), {
      recursive: true,
      filter: (f) => !/(^|\/)(node_modules|dist|\.venv)$/.test(f),
    });
  }
  symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'), 'dir');
  for (const pkg of ['apps/api', 'packages/documents', ...readModules(dir).map((module) => module.package)]) {
    const manifest = JSON.parse(readFileSync(join(dir, pkg, 'package.json'), 'utf8'));
    for (const name of Object.keys({ ...manifest.dependencies, ...manifest.devDependencies })) {
      const target = name.startsWith('@app/')
        ? join(dir, 'packages', name.slice(5))
        : join(root, pkg, 'node_modules', name);
      const link = join(dir, pkg, 'node_modules', name);
      mkdirSync(join(link, '..'), { recursive: true });
      symlinkSync(target, link, 'dir');
    }
  }
  return {
    edit(file, change) {
      const path = join(dir, file);
      const before = readFileSync(path, 'utf8');
      const after = change(before);
      assert.notEqual(after, before, 'Update mutation for ' + file);
      writeFileSync(path, after);
    },
    run(args, code) {
      const result = spawnSync(process.execPath, args, { cwd: dir, timeout: 30_000, encoding: 'utf8' });
      assert.ifError(result.error);
      assert.equal(result.status, code, result.stdout + result.stderr);
      return result.stdout + result.stderr;
    },
  };
}

void test('a renamed endpoint and SQL table are traced from edited sources without dist or a matching graph', (t) => {
  const f = copy(t);
  f.edit('apps/api/src/routes/orders/place.route.ts', (s) => s.replace("'/orders'", "'/purchases'"));
  f.edit('packages/billing/src/operations/issue/postgres.ts', (s) => s.replaceAll('invoices', 'receipts'));
  const flow = JSON.parse(f.run(['tools/flow/cli.mjs', 'POST', '/purchases', '--json'], 0));
  assert.equal(flow.path, '/purchases');
  assert.equal(flow.graph.state, 'stale');
  assert.deepEqual(flow.graph.nativeCalls, []);
  assert.ok(flow.steps.some((s) => s.label === 'INSERT billing.receipts'));
  assert.ok(!flow.steps.some((s) => s.label === 'INSERT billing.invoices'));
  assert.match(f.run(['tools/flow/cli.mjs', 'POST', '/orders'], 1), /FLOW-001/);
});

void test('unbound service cannot be connected to a same-named method by guessing', (t) => {
  const f = copy(t);
  f.edit('apps/api/src/app.ts', (s) =>
    s.replace('urls.orders, billing', 'urls.orders, { ...billing, issue: async () => {} }'),
  );
  const result = f.run(['tools/flow/cli.mjs', 'POST', '/orders'], 1);
  assert.match(result, /FLOW-003.*Cannot bind/);
  assert.doesNotMatch(result, /INSERT billing\.invoices/);
});

void test('static flow gate rejects the missing billing call even when the response is unchanged', (t) => {
  const f = copy(t);
  f.edit('packages/orders/src/operations/place/execute.ts', (s) =>
    s.replace('await issue({ orderId, payableCents });', 'void issue;'),
  );
  assert.match(f.run(['tools/flow/check.mjs'], 1), /FLOW-004/);
});

void test('a route file is not a registration when its generated mount is unreachable', (t) => {
  const f = copy(t);
  f.edit('apps/api/src/routes.generated.ts', (s) =>
    s.replace(/^(\s*)registerOrdersPlace\(/m, '$1if (false) registerOrdersPlace('),
  );
  assert.match(f.run(['tools/flow/check.mjs'], 1), /FLOW-004/);
});

void test('a structurally compatible stub cannot masquerade as an injected public operation', (t) => {
  const f = copy(t);
  f.edit('apps/api/src/routes.generated.ts', (s) =>
    s.replace(/place:\s*orders\.place\b/, 'place: async () => { throw new Error(); }'),
  );
  const result = f.run(['tools/flow/cli.mjs', 'POST', '/orders'], 1);
  assert.match(result, /FLOW-003.*Cannot bind/);
  assert.doesNotMatch(result, /INSERT orders\.orders/);
});

void test('an operation hidden behind a nested closure leaves a partial trace', (t) => {
  const f = copy(t);
  f.edit('packages/orders/src/operations/place/execute.ts', (s) =>
    s.replace('await issue({ orderId, payableCents });', 'await Promise.resolve().then(() => issue({ orderId, payableCents }));'),
  );
  assert.match(f.run(['tools/flow/cli.mjs', 'POST', '/orders'], 1), /FLOW-003.*nested callback/);
});
