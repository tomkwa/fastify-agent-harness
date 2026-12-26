// The one derived view of the modules. Tools take names, folders, roles and URLs from here and never
// name a module. check.ts (pnpm check:policy) proves on disk that each registered module is fully connected.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

export const registry = 'tools/architecture/modules.json';
const policy = z.strictObject({
  schema: z.string(),
  dependsOn: z.array(z.string()),
  exports: z.array(z.string()),
});
// A library is a shared package without a schema, routes or a service of its own.
export const registrySchema = z.strictObject({ libraries: z.array(z.string()), modules: z.record(z.string(), policy) });
// At most 57 characters: PostgreSQL cuts identifiers at 63 bytes, so longer <name>_owner and <name>_app could collide.
export const validName = (name: string) => /^[a-z][a-z0-9_]{0,56}$/.test(name);

// Names are validated before use, so they are safe as SQL identifiers and path segments.
export function modulePaths(name: string) {
  const base = 'packages/' + name;
  return {
    package: base,
    manifest: base + '/package.json',
    src: base + '/src',
    entry: base + '/src/index.ts',
    tests: base + '/tests',
    migrations: 'db/migrations/' + name,
    routes: 'apps/api/src/routes/' + name,
    owner: name + '_owner',
    login: name + '_app',
    env: name.toUpperCase() + '_DATABASE_URL',
    password: name.toUpperCase() + '_PASSWORD',
  };
}

// Dependencies first, so a module's migrations may rely on the modules it depends on.
export function readModules(root = '.') {
  const { modules } = registrySchema.parse(JSON.parse(readFileSync(join(root, registry), 'utf8')));
  const ordered = new Map<string, z.infer<typeof policy>>();
  const visit = (name: string, path: Array<string>) => {
    const spec = modules[name];
    if (!spec || !validName(name) || path.includes(name)) {
      throw new Error('[ARCH-008] Invalid module registry at ' + name + '. Run pnpm check:architecture.');
    }
    if (!ordered.has(name)) {
      spec.dependsOn.forEach((dep) => visit(dep, [...path, name]));
      ordered.set(name, spec);
    }
  };
  Object.keys(modules).sort().forEach((name) => visit(name, []));
  return [...ordered].map(([name, spec]) => ({
    name,
    ...spec,
    ...modulePaths(name),
    factories: spec.exports.filter((symbol) => /^create[A-Z]/.test(symbol)),
  }));
}
