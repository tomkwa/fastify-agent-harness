// The extractor sees a disposable TS-only workspace. Never run Graphify install or hooks.
import { analyze } from '../flow/analyze.ts';
import { appendFlow } from '../flow/overlay.mjs';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  watch,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { currentGraph, inputs, root, serialize, version } from './snapshot.ts';
import { modulePaths } from '../architecture/modules.ts';

const venv = join(root, 'node_modules/.cache/graphify-venv');
const bin = join(venv, 'bin', 'graphify');
const local = join(root, 'graphify-out');
const cache = join(local, 'graph.json');

function setup() {
  const result = spawnSync('uv', ['sync', '--project', 'tools/graph', '--frozen', '--python', '3.12'], {
    cwd: root,
    env: { ...process.env, UV_PROJECT_ENVIRONMENT: venv },
    stdio: 'inherit',
  });
  if (result.status !== 0) {
    throw new Error('Install uv and retry pnpm graph:setup. See docs/agents/flow.md.');
  }
}

function refresh() {
  if (!lstatSync(bin, { throwIfNoEntry: false })?.isFile()) {
    throw new Error('Run pnpm graph:setup first.');
  }
  mkdirSync(local, { recursive: true });
  if (!lstatSync(local).isDirectory()) {
    throw new Error('Use a regular graphify-out directory.');
  }
  const input = inputs();
  const temp = mkdtempSync(join(tmpdir(), 'harness-graph-'));
  const next = join(local, randomUUID() + '.tmp');
  try {
    const work = join(temp, 'code');
    for (const [file, body] of input.sources) {
      const target = join(work, file);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, body);
    }
    const paths = Object.fromEntries(
      Object.keys(input.modules).map((name) => ['@app/' + name, ['./' + modulePaths(name).entry]]),
    );
    writeFileSync(join(work, 'tsconfig.json'), JSON.stringify({ compilerOptions: { paths } }));
    writeFileSync(join(work, '.graphifyignore'), 'tsconfig.json\n');
    const env = {
      PATH: process.env.PATH,
      HOME: temp,
      TMPDIR: temp,
      PYTHONUTF8: '1',
      PYTHONHASHSEED: '0',
      OPENBLAS_NUM_THREADS: '1',
    };
    const check = spawnSync(
      join(venv, 'bin', 'python'),
      ['-I', '-c', 'from importlib.metadata import version;print(version("graphifyy"))'],
      { cwd: temp, env, encoding: 'utf8' },
    );
    if (check.status !== 0 || check.stdout.trim() !== version) {
      throw new Error('Graphify version mismatch. Run pnpm graph:setup.');
    }
    const result = spawnSync(bin, ['extract', '.', '--code-only', '--no-cluster', '--max-workers', '1'], {
      cwd: work,
      env,
      timeout: 120_000,
      encoding: 'utf8',
      maxBuffer: 4 * 1024 * 1024,
    });
    if (result.status !== 0) {
      throw new Error(
        'Graphify extraction failed. Check pnpm graph:setup and TS paths. ' + (result.error?.code ?? ''),
      );
    }
    const raw = JSON.parse(readFileSync(join(work, 'graphify-out/graph.json'), 'utf8'));
    if (input.sources.has('apps/api/src/app.ts')) {
      for (const flow of analyze()) {
        appendFlow(raw, flow);
      }
    }
    const json = serialize(raw, input);
    if (inputs().digest !== input.digest) {
      throw new Error('Sources changed during extraction. Retry pnpm graph:refresh.');
    }
    writeFileSync(next, json, { flag: 'wx', mode: 0o600 });
    renameSync(next, cache);
    process.stdout.write(
      'Graphify ' +
        version +
        ' | ' +
        input.sources.size +
        ' TS files | ' +
        raw.nodes.length +
        ' nodes | ' +
        raw.edges.length +
        ' edges | graphify-out/graph.json\n',
    );
  } finally {
    rmSync(temp, { recursive: true, force: true });
    rmSync(next, { force: true });
  }
}

function watchSources() {
  let timer;
  const changed = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      try {
        if (currentGraph().state !== 'local') {
          refresh();
        }
      } catch (error) {
        process.stderr.write('[GRAPH] ' + error.message + ' Waiting for next edit.\n');
      }
    }, 850);
  };
  const names = Object.keys(inputs().modules);
  const folders = [
    'apps/api/src',
    ...names.flatMap((n) => [modulePaths(n).src, modulePaths(n).tests]),
  ].filter((path) => existsSync(join(root, path)));
  if (currentGraph().state !== 'local') {
    refresh();
  }
  for (const path of folders) {
    watch(join(root, path), { recursive: true }, changed);
  }
  watch(join(root, 'tools/architecture'), (_, file) => {
    if (!file || file === 'modules.json') {
      changed();
    }
  });
  changed();
  process.stdout.write('Watching TS sources. Restart after changing registered modules.\n');
}

function status() {
  const graph = currentGraph();
  if (!('data' in graph)) {
    throw new Error(graph.state + '. Run pnpm graph:refresh or pnpm graph:setup.');
  }
  process.stdout.write(
    'Graphify ' +
      version +
      ' | ' +
      graph.state +
      ' | ' +
      graph.data.nodes.length +
      ' nodes | ' +
      graph.data.edges.length +
      ' edges\n',
  );
}

function query(args) {
  const graph = currentGraph();
  if (!('path' in graph)) {
    throw new Error(graph.state + '. Run pnpm graph:refresh.');
  }
  const [question] = args;
  if (args.length !== 1 || !question || question.startsWith('-') || question.length > 240) {
    throw new Error('Usage: pnpm graph:query "issueInvoice"');
  }
  const options = /^(GET|HEAD|PUT|POST|DELETE|PATCH|OPTIONS) [/]/.test(question)
    ? ['--seed', question, '--depth', '6', '--budget', '1200']
    : ['--depth', '2', '--budget', '500'];
  const result = spawnSync(bin, ['query', question, ...options, '--graph', graph.path], {
    cwd: root,
    stdio: 'inherit',
    timeout: 15_000,
    env: { PATH: process.env.PATH, HOME: venv, PYTHONUTF8: '1' },
  });
  if (result.error) {
    throw new Error('Graphify query failed. Run pnpm graph:setup.');
  }
  process.exitCode = result.status ?? 1;
}

try {
  const [action, ...args] = process.argv.slice(2);
  if (action === 'setup') {
    setup();
    refresh();
  } else if (action === 'refresh') {
    refresh();
  } else if (action === 'watch') {
    watchSources();
  } else if (action === 'status') {
    status();
  } else if (action === 'query') {
    query(args);
  } else {
    throw new Error('Unknown Graphify command.');
  }
} catch (error) {
  process.stderr.write('[GRAPH] ' + error.message + '\n');
  process.exitCode = 1;
}
