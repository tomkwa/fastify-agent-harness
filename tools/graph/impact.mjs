import { impact } from './trace.ts';
const args = process.argv.slice(2);
try {
  if (args.length !== 2) {
    throw new Error('Usage: pnpm impact <owner> <method-or-symbol>');
  }
  process.stdout.write(impact(...args) + '\n');
} catch (error) {
  process.stderr.write('[GRAPH] ' + error.message + '\n');
  process.exitCode = 1;
}
