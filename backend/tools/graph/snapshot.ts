// The prompt hook only reads local files. Hash bytes, including new files outside Git.
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { modulePaths, registry } from '../architecture/modules.ts';

export const root = realpathSync(join(import.meta.dirname, '../..'));
export const version = '0.9.131';
export const maxGraphBytes = 32 * 1024 * 1024;
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
const name = z.string().regex(/^[a-z][a-z0-9_]{0,62}$/);
const policy = z.object({ modules: z.record(name, z.object({ dependsOn: z.array(name) })) });

function read(path: string, limit: number) {
  const stat = lstatSync(path);
  if (!stat.isFile() || stat.size > limit || realpathSync(path) !== path) {
    throw new Error('Unsupported file or link in graph input.');
  }
  return readFileSync(path, 'utf8').replaceAll('\r\n', '\n');
}

function paths(base: string, files: Set<string>) {
  const dir = join(root, base);
  if (realpathSync(dir) !== dir) {
    throw new Error('Linked source directory.');
  }
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) {
      throw new Error('Linked source.');
    }
    if (['dist', 'node_modules', 'coverage', '.git'].includes(entry.name)) {
      continue;
    }
    const relative = base + '/' + entry.name;
    if (entry.isDirectory()) {
      paths(relative, files);
    } else if (/\.[cm]?ts$/.test(entry.name)) {
      if (!/^[\w./-]+$/.test(relative) || !entry.isFile()) {
        throw new Error('Unsupported TS path.');
      }
      files.add(relative);
    }
  }
}

export function inputs() {
  const config = read(join(root, registry), 1024 * 1024);
  const { modules } = policy.parse(JSON.parse(config));
  const names = Object.keys(modules).sort();
  const files = new Set<string>();
  paths('apps/api/src', files);
  for (const owner of names) {
    const { src, tests } = modulePaths(owner);
    paths(src, files);
    // A module may have only HTTP scenario tests. A missing src still fails above.
    if (existsSync(join(root, tests))) {
      paths(tests, files);
    }
  }
  const sources = new Map<string, string>();
  const digest = createHash('sha256').update('ts-v2:' + version + ':' + config);
  // Route enrichment also depends on package exports and the compiler adapter.
  if (files.has('apps/api/src/app.ts')) {
    for (const item of [
      'tools/flow/analyze.ts',
      'tools/flow/overlay.mjs',
      'apps/api/package.json',
      ...names.map((n) => modulePaths(n).manifest),
    ]) {
      digest.update(hash(read(join(root, item), 2 * 1024 * 1024)));
    }
  }
  let length = 0;
  for (const path of [...files].sort()) {
    const body = read(join(root, path), 2 * 1024 * 1024);
    length += Buffer.byteLength(body);
    if (length > 32 * 1024 * 1024) {
      throw new Error('Source budget exceeded.');
    }
    sources.set(path, body);
    digest.update('\0' + path + ':' + hash(body));
  }
  return { sources, modules, digest: digest.digest('hex') };
}

const extraction = z.object({
  nodes: z
    .array(
      z.object({
        id: z.string(),
        label: z.string(),
        source_file: z.string(),
        source_location: z.string().optional(),
      }),
    )
    .min(1),
  edges: z.array(
    z.object({
      source: z.string(),
      target: z.string(),
      relation: z.string(),
      source_file: z.string().optional(),
      source_location: z.string().optional(),
      confidence: z.string().optional(),
      _origin: z.string().optional(),
    }),
  ),
});
export type Graph = z.infer<typeof extraction>;
type Inputs = ReturnType<typeof inputs>;

function validate(raw: unknown, input: Inputs) {
  const data = extraction.parse(raw);
  const paths = new Set(data.nodes.map((n) => n.source_file));
  const ids = new Set(data.nodes.map((n) => n.id));
  if (
    ids.size !== data.nodes.length ||
    [...paths].some((p) => p && !input.sources.has(p)) ||
    [...input.sources.keys()].some((p) => !paths.has(p)) ||
    data.edges.some(
      (e) => !ids.has(e.source) || !ids.has(e.target) || (e.source_file && !input.sources.has(e.source_file)),
    )
  ) {
    throw new Error('Graph does not match the indexed TS files.');
  }
  return data;
}

export function serialize(raw: Graph, input: Inputs) {
  validate(raw, input);
  const harness = { version, digest: input.digest, checksum: hash(JSON.stringify(raw)) };
  const json = JSON.stringify({ ...raw, harness }) + '\n';
  if (Buffer.byteLength(json) > maxGraphBytes) {
    throw new Error('Graph size limit exceeded.');
  }
  return json;
}

type Current =
  | { state: 'starter' | 'local'; path: string; data: Graph; modules: Inputs['modules'] }
  | { state: 'missing' | 'invalid' | 'stale' };

export function currentGraph(): Current {
  try {
    const local = join(root, 'graphify-out');
    const stat = lstatSync(local, { throwIfNoEntry: false });
    if (stat && !stat.isDirectory()) {
      return { state: 'invalid' };
    }
    const file = join(local, 'graph.json');
    const hasLocal = Boolean(lstatSync(file, { throwIfNoEntry: false }));
    const path = hasLocal ? file : join(root, 'tools/graph/starter/graph.json');
    if (!lstatSync(path, { throwIfNoEntry: false })) {
      return { state: 'missing' };
    }
    const full: unknown = JSON.parse(read(path, maxGraphBytes));
    if (typeof full !== 'object' || full === null || !('harness' in full)) {
      return { state: 'invalid' };
    }
    const { harness: meta, ...raw } = full;
    const harness = z.object({ checksum: z.string(), version: z.string(), digest: z.string() }).parse(meta);
    if (harness.checksum !== hash(JSON.stringify(raw))) {
      return { state: 'invalid' };
    }
    const input = inputs();
    if (harness.version !== version || input.digest !== harness.digest) {
      return { state: 'stale' };
    }
    return {
      state: hasLocal ? 'local' : 'starter',
      path,
      data: validate(raw, input),
      modules: input.modules,
    };
  } catch {
    return { state: 'invalid' };
  }
}
