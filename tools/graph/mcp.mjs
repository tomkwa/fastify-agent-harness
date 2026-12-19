// One process owns stdio. Keep the protocol stream free from banners and package manager output.
import { accessSync, constants } from 'node:fs';
import { join } from 'node:path';
import { currentGraph } from './snapshot.ts';

const graph = currentGraph();
if (!('path' in graph)) {
  process.stderr.write('[Graphify MCP] Graph ' + graph.state + '. Run pnpm graph:refresh and reconnect.\n');
  process.exitCode = 1;
} else {
  const bin = join(import.meta.dirname, '../../node_modules/.cache/graphify-venv/bin');
  const server = join(bin, 'graphify-mcp');
  try {
    accessSync(server, constants.X_OK);
    process.execve(server, [server, '--transport', 'stdio', '--graph', graph.path], {
      PATH: bin,
      PYTHONNOUSERSITE: '1',
      PYTHONUTF8: '1',
    });
  } catch {
    process.stderr.write(
      '[Graphify MCP] Unable to start. Run pnpm graph:setup with Node 24 on Linux, macOS or WSL.\n',
    );
    process.exitCode = 1;
  }
}
