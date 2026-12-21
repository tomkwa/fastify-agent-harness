import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const project = createRequire(resolve('package.json'));
const ts = project('typescript');
const forward = 'billing.issue(input)';

const setup = `
import type { Orders } from '@app/orders';
import type { Billing } from '@app/billing';
declare const input: Parameters<Orders['place']>[0];
declare const billing: Billing;
const { orderId } = input;

// Alternative public contract, with distinct field names only.
declare const named: { issue(i: { orderId: string; payableCents: number }): Promise<void> };

// Private to Orders. Only the domain calculation returns Payable.
declare const brand: unique symbol;
type Original = number & { readonly [brand]: 'original' };
type Payable = number & { readonly [brand]: 'payable' };
declare const original: Original;
declare function price(cents: Original, discountPct: number): Payable;
type Issue = (i: { orderId: string; payableCents: Payable }) => Promise<void>;
const issue: Issue = ({ orderId, payableCents }) => billing.issue({ orderId, amountCents: payableCents });
`;
const cases = [
  [forward, null],
  ['named.issue(input)', 2345],
  ['named.issue({ orderId, payableCents: input.amountCents })', null],
  ['issue({ orderId, payableCents: input.amountCents })', 2322],
  ['issue({ orderId, payableCents: original })', 2322],
  ['issue({ orderId, payableCents: price(original, input.discountPct ?? 0) })', null],
];

// Resolve the real package exports as an API consumer. No fixture is written to the project.
const file = ts.normalizePath(resolve('apps/api/src/money-probe.mts'));
const source = setup + cases.map(([code]) => code + ';').join('\n');
const config = ts.convertCompilerOptionsFromJson(project('./tsconfig.base.json').compilerOptions, process.cwd());
assert.deepEqual(config.errors, []);
const host = ts.createCompilerHost(config.options);
const read = host.readFile;
host.readFile = (name) => (name === file ? source : read(name));
const program = ts.createProgram([file], config.options, host);
const checks = cases.map(([expression]) => ({ expression, diagnostic: null }));
const firstCase = setup.split('\n').length - 1;
for (const d of ts.getPreEmitDiagnostics(program)) {
  const message = ts.flattenDiagnosticMessageText(d.messageText, '\n');
  assert.equal(d.file?.fileName, file, message);
  const check = checks[d.file.getLineAndCharacterOfPosition(d.start).line - firstCase];
  assert.ok(check, message);
  assert.equal(check.diagnostic, null, message);
  check.diagnostic = d.code;
}
assert.deepEqual(checks.map((c) => c.diagnostic), cases.map(([, code]) => code));

// Child runs in the workspace that depends on both packages. Use separate IDs in a disposable cluster.
const runtime = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '--eval', `
  import assert from 'node:assert/strict';
  import { createBilling } from '@app/billing';
  import { createOrders } from '@app/orders';
  import { temporaryDatabase } from '../../tools/db/cluster.mjs';

  await temporaryDatabase(async ({ admin, urls }) => {
    const onError = () => assert.fail('Unexpected idle database error');
    const billing = createBilling(urls.billing, onError);
    const orders = createOrders(urls.orders, billing, onError);
    const input = { orderId: 'forwarded', amountCents: 101, discountPct: 50 };
    const wrong = createOrders(urls.orders, { issue: () => ${forward} }, onError);
    try {
      const current = await orders.place({ ...input, orderId: 'current' });
      const forwarded = await wrong.place(input);
      const { rows } = await admin.query(
        'SELECT o.id, o.original_amount_cents AS original, o.discount_pct AS discount, ' +
        'o.amount_cents AS ordered, i.amount_cents AS invoiced ' +
        'FROM orders.orders o JOIN billing.invoices i ON i.order_id = o.id ORDER BY o.id'
      );
      let retry;
      await assert.rejects(orders.place(input), (error) => {
        retry = error.code;
        return retry === 'INVOICE_AMOUNT_CONFLICT';
      });
      process.stdout.write(JSON.stringify({ returned: [current, forwarded], rows, retry }));
    } finally {
      await Promise.all([wrong.close(), orders.close(), billing.close()]);
    }
  });
`], { cwd: resolve('apps/api'), encoding: 'utf8' }));
assert.deepEqual(runtime.rows, [
  { id: 'current', original: 101, discount: 50, ordered: 51, invoiced: 51 },
  { id: 'forwarded', original: 101, discount: 50, ordered: 51, invoiced: 101 },
]);
assert.deepEqual(runtime.returned, runtime.rows.map(({ id, ordered }) => ({
  orderId: id, amountCents: ordered, status: 'invoiced',
})));
process.stdout.write(JSON.stringify({ typescript: ts.version, checks, runtime }, null, 2) + '\n');
