import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Preload this file with a query only inside a fresh child process.
// Replace exactly the two compiled calls in memory and leave dist intact.
const variant = new URL(import.meta.url).searchParams.get('fault');
if (variant) {
  const target = new URL('../../packages/orders/dist/application/placeOrder.js', import.meta.url).href;
  registerHooks({
    load(url, context, next) {
      const loaded = next(url, context);
      if (url !== target) {
        return loaded;
      }
      const code = loaded.source.toString();
      const save = 'await save({ orderId, originalAmountCents, discountPct, amountCents });';
      const bill = 'await billing.issue({ orderId, amountCents });';
      assert.ok(code.includes(save) && code.includes(bill), 'Update the HTTP mutation fixture.');
      const withoutInvoice = code.replace(bill, '');
      const source =
        variant === 'reverse' ? withoutInvoice.replace(save, bill + '\n' + save) : withoutInvoice;
      return { ...loaded, source };
    },
  });
} else if (!new URL(import.meta.url).search) {
  const file = fileURLToPath(new URL('./http.test.mjs', import.meta.url));
  const order = { login: 'orders_app', target: 'orders.orders', id: 'http-001', amount: 12_990 };
  const invoice = { login: 'billing_app', target: 'billing.invoices', id: 'http-001', amount: 12_990 };
  for (const [fault, title, rows] of [
    ['reverse', 'reversed writes', [invoice, order]],
    ['omit', 'a missing invoice', [order]],
  ]) {
    void test('HTTP audit detects ' + title + ' despite an invoiced response', () => {
      const env = { ...process.env };
      delete env.NODE_TEST_CONTEXT;
      const result = spawnSync(
        process.execPath,
        [
          '--import',
          import.meta.url + '?fault=' + fault,
          '--test',
          '--test-reporter',
          import.meta.url + '?report',
          file,
        ],
        { encoding: 'utf8', env, timeout: 30_000 },
      );
      assert.ifError(result.error);
      assert.equal(result.status, 1, result.stderr);
      assert.ok(result.stdout, 'Expected the audit assertion to fail. ' + result.stderr);
      assert.deepEqual(JSON.parse(result.stdout), { expected: [order, invoice], actual: rows });
    });
  }
}

// Emit only the specific audit diff. A crash or another assertion cannot satisfy the parent test.
export default async function* report(events) {
  for await (const { type, data } of events) {
    if (type === 'test:fail' && data.name === 'inserts the order before its invoice under separate logins') {
      const failure = data.details.error.cause;
      if (failure?.code === 'ERR_ASSERTION') {
        yield JSON.stringify({ expected: failure.expected, actual: failure.actual });
      }
    }
  }
}
