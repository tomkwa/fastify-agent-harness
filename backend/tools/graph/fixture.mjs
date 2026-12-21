import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { root } from './snapshot.ts';

// A small independent project keeps regression tests useful after the starter evolves.
export async function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'graph lab '));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'), 'dir');
  const at = (p) => join(dir, p);
  const write = (p, s) => {
    mkdirSync(dirname(at(p)), { recursive: true });
    writeFileSync(at(p), s);
  };
  for (const file of [
    'graph/snapshot.ts',
    'graph/trace.ts',
    'graph/build.mjs',
    'flow/analyze.ts',
    'flow/overlay.mjs',
    'factory/brief.ts',
    'hooks/brief.mjs',
    'architecture/modules.ts',
  ]) {
    mkdirSync(dirname(at('tools/' + file)), { recursive: true });
    copyFileSync(join(root, 'tools', file), at('tools/' + file));
  }
  const modules = {
    sales: { schema: 'sales', dependsOn: ['ledger'], exports: ['Sales'] },
    ledger: { schema: 'ledger', dependsOn: [], exports: ['Ledger'] },
  };
  write('tools/architecture/modules.json', JSON.stringify({ modules }));
  const app = 'packages/ledger/src/operations/deposit/execute.ts';
  const adapter = 'packages/ledger/src/infrastructure/wire.ts';
  const domain = 'packages/ledger/src/domain/validateCredit.ts';
  const test = 'packages/ledger/tests/postCredit.test.ts';
  write('apps/api/src/demo.ts', "import { wire } from '@app/ledger';\nwire();");
  write('packages/sales/src/contracts/Sales.ts', 'export interface Sales { buy(): void; }');
  write('packages/sales/src/index.ts', "export type { Sales } from './contracts/Sales.js';");
  write(
    'packages/sales/src/operations/buy/execute.ts',
    "import type { Ledger } from '@app/ledger';\nexport function buy(port: Ledger){ port.post(); }",
  );
  write(
    'packages/sales/tests/buy.test.ts',
    "import { buy } from '../src/operations/buy/execute.js';\nbuy({post(){}});",
  );
  write('packages/ledger/src/contracts/Ledger.ts', 'export interface Ledger { post(): void; }');
  write(
    'packages/ledger/src/index.ts',
    "export type { Ledger } from './contracts/Ledger.js';\nexport { wire } from './infrastructure/wire.js';",
  );
  write(
    adapter,
    "import { postCredit } from '../operations/deposit/execute.js';\nexport function wire(){ return { post: () => postCredit() }; }",
  );
  write(
    app,
    "import { validateCredit } from '../../domain/validateCredit.js';\nexport function postCredit(){ validateCredit(); }",
  );
  write(test, "import { postCredit } from '../src/operations/deposit/execute.js';\npostCredit();");
  write(domain, 'export function validateCredit(){ return true; }');
  write('packages/ledger/src/operations/aaa/execute.ts', 'export function aaa(){return 1;}');
  write(
    'packages/ledger/tests/aaa.test.ts',
    "import { aaa } from '../src/operations/aaa/execute.js';\naaa();",
  );
  const load = (p) => import(pathToFileURL(at('tools/' + p)).href);
  const snapshot = await load('graph/snapshot.ts');
  const { brief } = await load('factory/brief.ts');
  const { impact } = await load('graph/trace.ts');
  return { dir, at, write, snapshot, brief, impact, domain, test, adapter, app };
}
