// Reviewed invariant of the example endpoint. The analyzer itself has no route map.
import { analyze } from './analyze.ts';
const flows = analyze();
const seen = new Set();
for (const flow of flows) {
  const key = flow.method + ' ' + flow.path;
  if (seen.has(key) || flow.problems.length) {
    const reason = seen.has(key) ? 'duplicate route' : flow.problems.join(', ');
    process.stderr.write('[FLOW-003] ' + key + ' — ' + reason + '. Check pnpm flow ' + key + '.\n');
    process.exitCode = 1;
  }
  seen.add(key);
}
const route = flows.find((f) => f.method === 'POST' && f.path === '/orders');
const effects = route?.steps
  .filter((s) => s.kind === 'port' || (s.kind === 'sql' && !s.label.startsWith('SELECT ')))
  .map((s) => s.label);
if (effects?.join(',') !== 'Orders.place,INSERT orders.orders,Billing.issue,INSERT billing.invoices') {
  process.stderr.write(
    '[FLOW-004] Review pnpm flow POST /orders. Restore the typed Orders.place and Billing.issue ports, then the order and invoice writes in that order. Run pnpm test:http.\n',
  );
  process.exitCode = 1;
} else if (!process.exitCode) {
  process.stdout.write('PASS public ports and ordered SQL sites. Verify execution with pnpm test:http.\n');
}
