import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Preload this file with a query only inside a fresh child process.
// Decorate the application ports in memory. An unrelated refactor of the call syntax
// must not break the negative controls. The real domain and both real DB clients run.
const variant = new URL(import.meta.url).searchParams.get('fault');
if (variant) {
  assert.ok(['omit', 'reverse'].includes(variant));
  const target = new URL('../../packages/orders/dist/application/placeOrder.js', import.meta.url).href;
  registerHooks({
    load(url, context, next) {
      if (url !== target) {
        return next(url, context);
      }
      const source = `
        import { placeOrder as real } from ${JSON.stringify(target + '?actual')};
        export async function placeOrder(input, save, billing) {
          if (input.orderId !== 'http-001') return real(input, save, billing);
          if (${variant === 'omit'}) {
            return real(input, save, { issue: async () => {} });
          }
          let pending;
          return real(input, async order => { pending = order; }, {
            issue: async invoice => {
              await billing.issue(invoice);
              await save(pending);
            }
          });
        }
      `;
      return { format: 'module', source, shortCircuit: true };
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
