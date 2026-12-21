// Reproduce against the unpacked vertical starter. Only the disposable copy changes.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { hash } from 'node:crypto';
import { channel } from 'node:diagnostics_channel';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const get = "api.get('/status', async () => ({ ok: true }));";
const cases = [
  { id: 'baseline' },
  { id: 'inline-auto-head', add: get, status: 200, head: 200, auto: ['HEAD /status'] },
  {
    id: 'inline-no-head',
    add: "api.get('/status', { exposeHeadRoute: false }, async () => ({ ok: true }));",
    status: 200,
  },
  {
    id: 'external-plugin', plugin: true, add: 'api.register(statusPlugin);',
    status: 200, head: 200, auto: ['HEAD /status'], runtimeOnly: ['GET /status'],
  },
  {
    id: 'route-object',
    add: "api.route({ method: 'GET', url: '/status', handler: async () => ({ ok: true }) });",
    status: 200, head: 200, auto: ['HEAD /status'], runtimeOnly: ['GET /status'],
  },
  {
    id: 'prefixed-plugin',
    add: "api.register(async (scope) => { scope.get('/status', async () => ({ ok: true })); }, { prefix: '/v1' });",
    prefixed: 200, auto: ['HEAD /v1/status'], runtimeOnly: ['GET /v1/status'], staticOnly: ['GET /status'],
  },
  {
    id: 'explicit-head',
    add: "api.route({ method: 'HEAD', url: '/status', handler: async () => ({ ok: true }) });\n  " + get,
    status: 200, head: 200, runtimeOnly: ['HEAD /status'],
  },
  {
    id: 'unregistered-get', add: 'if (api.server.listening) { ' + get + ' }',
    staticOnly: ['GET /status'],
  },
  { id: 'missing-orders', moveOrders: true },
];

const source = realpathSync(resolve(process.argv[2] ?? '.'));
const read = (file) => readFileSync(file, 'utf8');
const order = (a, b) => a.localeCompare(b, 'en');
const cwd = mkdtempSync(join(tmpdir(), 'fastify-routes-'));
const local = (file) => join(cwd, file);
const url = (file) => pathToFileURL(local(file)).href;

function prepare() {
  const { files } = JSON.parse(read(join(source, '.starter.json')));
  const wanted = /^(?:apps\/api\/|packages\/|tools\/flow\/(?:analyze\.ts|check\.mjs)$|tools\/graph\/snapshot\.ts$|package\.json$|pnpm-|tsconfig\.base\.json$)/;
  const inputs = files.filter((file) => wanted.test(file)).map((file) => {
    assert(file.split('/').every((part) => /^[\w.-]+$/.test(part) && part !== '.' && part !== '..'));
    const path = join(source, file);
    assert.equal(realpathSync(path), path);
    const bytes = readFileSync(path);
    mkdirSync(dirname(local(file)), { recursive: true });
    writeFileSync(local(file), bytes, { flag: 'wx' });
    return [file, hash('sha256', bytes)];
  });
  const sha256 = hash('sha256', JSON.stringify(inputs));
  assert.equal(sha256, '14149e0899ff47b9e471eb5ace64a3df6544181ddabaa2d0debaa315dd8e12ed',
    'Use the unmodified fastify-factory-vertical starter. The selected inputs have changed.');
  pnpm(['install', '--offline', '--frozen-lockfile', '--ignore-scripts']);
  return sha256;
}

function pnpm(args, expected = 0) {
  const result = spawnSync('pnpm', args, { cwd, encoding: 'utf8', timeout: 180_000 });
  assert.ifError(result.error);
  assert.equal(result.status, expected, result.stdout + result.stderr);
  if (expected !== 0) {
    assert.match(result.stderr, /\[FLOW-004\]/);
  }
  return result;
}

function variant(original, spec) {
  const plugin = local('apps/api/src/status.ts');
  rmSync(plugin, { force: true });
  let app = original;
  if (spec.plugin) {
    writeFileSync(plugin, [
      "import type { FastifyPluginAsync } from 'fastify';",
      'export const statusPlugin: FastifyPluginAsync = async (api) => { ' + get + ' };',
    ].join('\n'));
    app = "import { statusPlugin } from './status.js';\n" + app;
  }
  if (spec.add) {
    app = app.replace('  return api;', '  ' + spec.add + '\n  return api;');
  }
  if (spec.moveOrders) {
    app = app.replace("('/orders', { schema }", "('/archived-orders', { schema }");
  }
  writeFileSync(local('apps/api/src/app.ts'), app);
  pnpm(['exec', 'tsc', '-b', 'apps/api']);
}

async function observe(id) {
  const { buildApi } = await import(url('apps/api/dist/app.js') + '?case=' + id);
  const routes = new Set();
  const automatic = new Set();
  const init = channel('fastify.initialization');
  const attach = ({ fastify }) => {
    fastify.addHook('onRoute', ({ method, url: path, isGeneratedHeadRoute }) => {
      for (const verb of [method].flat()) {
        routes.add(verb + ' ' + path);
        if (verb === 'HEAD' && isGeneratedHeadRoute === true) {
          automatic.add('HEAD ' + path);
        }
      }
    });
  };
  init.subscribe(attach);
  let api;
  try {
    api = buildApi({ orders: 'postgresql://127.0.0.1:1/orders', billing: 'postgresql://127.0.0.1:1/billing' });
  } finally {
    init.unsubscribe(attach);
  }
  try {
    await api.ready();
    const inject = {};
    for (const key of ['GET /status', 'HEAD /status', 'GET /v1/status', 'POST /orders']) {
      const [method, path] = key.split(' ');
      const request = method === 'POST' ? { method, url: path, payload: {} } : { method, url: path };
      const response = await api.inject(request);
      inject[key] = response.statusCode;
      if (method === 'GET' && response.statusCode === 200) {
        assert.deepEqual(response.json(), { ok: true });
      }
    }
    return { runtime: [...routes].sort(order), autoHead: [...automatic].sort(order), inject };
  } finally {
    await api.close();
  }
}

function compare(staticRoutes, { runtime, autoHead }) {
  // Fastify 5.12.10 marks generated HEAD. Keep explicit HEAD in both directions.
  const exposed = runtime.filter((key) => !autoHead.includes(key) || !runtime.includes('GET ' + key.slice(5)));
  const runtimeOnly = exposed.filter((key) => !staticRoutes.includes(key));
  const staticOnly = staticRoutes.filter((key) => !exposed.includes(key));
  return { runtimeOnly, staticOnly, inventoryPass: !runtimeOnly.length && !staticOnly.length };
}

try {
  const inputsSha256 = prepare();
  const pnpmVersion = pnpm(['--version']).stdout.trim();
  const { analyze } = await import(url('tools/flow/analyze.ts'));
  const original = read(local('apps/api/src/app.ts'));
  const results = [];
  for (const spec of cases) {
    process.stderr.write('Testing ' + spec.id + '\n');
    variant(original, spec);
    const checkFlowExit = pnpm(['check:flow'], spec.moveOrders ? 1 : 0).status;
    const staticRoutes = [...new Set(analyze().map((r) => r.method + ' ' + r.path))].sort(order);
    const observation = await observe(spec.id);
    const diff = compare(staticRoutes, observation);
    assert.deepEqual(observation.inject, {
      'GET /status': spec.status ?? 404,
      'HEAD /status': spec.head ?? 404,
      'GET /v1/status': spec.prefixed ?? 404,
      'POST /orders': spec.moveOrders ? 404 : 400,
    });
    assert.deepEqual(observation.autoHead, spec.auto ?? []);
    assert.deepEqual(diff.runtimeOnly, spec.runtimeOnly ?? []);
    assert.deepEqual(diff.staticOnly, spec.staticOnly ?? []);
    assert(staticRoutes.includes(spec.moveOrders ? 'POST /archived-orders' : 'POST /orders'));
    const combinedPass = checkFlowExit === 0 && diff.inventoryPass;
    results.push({ id: spec.id, checkFlowExit, staticRoutes, ...observation, ...diff, combinedPass });
  }
  const fastify = JSON.parse(read(local('apps/api/node_modules/fastify/package.json'))).version;
  const report = { node: process.version, pnpm: pnpmVersion, fastify, inputsSha256, results };
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
} finally {
  rmSync(cwd, { force: true, recursive: true });
}
