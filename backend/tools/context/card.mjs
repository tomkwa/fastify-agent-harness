import { analyze } from '../flow/analyze.ts';
import { report } from '../flow/report.ts';
import { checkCards, operationCard } from './operation.mjs';

const args = process.argv.slice(2);
try {
  if (args.length === 1 && args[0] === '--check') {
    const flows = analyze();
    const count = checkCards(flows);
    process.stdout.write(
      'PASS ' + flows.length + ' routes, ' + count + ' scenario IDs matched to literal test titles.\n',
    );
  } else if (args.length === 2) {
    process.stdout.write(operationCard(report(args[0].toUpperCase(), args[1])).text + '\n');
  } else {
    throw new Error('Usage: pnpm card POST /orders | --check');
  }
} catch (error) {
  process.stderr.write(
    (/^(?:\[MAP\]|\[FLOW-|\[FACTORY-|Usage:)/.test(error.message)
      ? error.message
      : '[MAP] Verify the source, module policy and snapshot. Run pnpm check:architecture and pnpm flow.') +
      '\n',
  );
  process.exitCode = 1;
}
