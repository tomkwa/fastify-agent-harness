import { analyze } from './analyze.ts';
import { report, render } from './report.ts';
const args = process.argv.slice(2);
try {
  if (!args.length) {
    const routes = analyze().map((f) => f.method + ' ' + f.path);
    process.stdout.write(routes.join('\n') + '\n');
    if (!routes.length) {
      process.exitCode = 1;
    }
  } else {
    if (args.length !== 2 && !(args.length === 3 && args[2] === '--json')) {
      throw new Error('Usage: pnpm flow POST /orders [--json]');
    }
    const flow = report(args[0].toUpperCase(), args[1]);
    process.stdout.write((args[2] ? JSON.stringify(flow, null, 2) : render(flow)) + '\n');
    if (flow.problems.length) {
      process.exitCode = 1;
    }
  }
} catch (error) {
  process.stderr.write(
    (error.message.startsWith('[FLOW-') || error.message.startsWith('Usage:')
      ? error.message
      : '[FLOW-002] Run pnpm check:types and check the workspace.') + '\n',
  );
  process.exitCode = 1;
}
