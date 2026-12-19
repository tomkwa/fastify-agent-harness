// Reviewed invariant of the example endpoint. The analyzer itself has no route map.
import { analyze } from './analyze.ts';
const flows = analyze().filter((f) => f.method === 'POST' && f.path === '/orders');
const route = flows.at(0);
const writes = (route?.steps ?? []).filter((s) => s.kind === 'sql' && !s.label.startsWith('SELECT '));
const expected = ['INSERT orders.orders', 'INSERT billing.invoices'];
const ports = route?.steps.filter((s) => s.kind === 'port').map((s) => s.label);
if (
  flows.length !== 1 ||
  !route ||
  route.problems.length ||
  writes.length !== 2 ||
  writes.some((step, i) => step.label !== expected[i]) ||
  ports?.join(',') !== 'Orders.place,Billing.issue'
) {
  process.stderr.write(
    '[FLOW-004] Review pnpm flow POST /orders. Restore the typed Orders.place and Billing.issue ports, then the order and invoice writes in that order. Run pnpm test:http.\n',
  );
  process.exitCode = 1;
} else {
  process.stdout.write('PASS public ports and ordered SQL sites. Verify execution with pnpm test:http.\n');
}
