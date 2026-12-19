import { brief } from './brief.ts';
const args = process.argv.slice(2);
if (args.length < 2 || args.length > 3) {
  process.stderr.write('Usage: pnpm brief <owner> <method> [dependency]\n');
  process.exitCode = 2;
} else {
  try {
    process.stdout.write(brief(...args) + '\n');
  } catch (error) {
    const message =
      error instanceof Error && error.message.startsWith('[FACTORY-')
        ? error.message
        : '[FACTORY-003] Check registry and source files with pnpm check:architecture.';
    process.stderr.write(message + '\n');
    process.exitCode = 1;
  }
}
