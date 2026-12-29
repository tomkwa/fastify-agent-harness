# Import rules and error codes

The [module registry](../../tools/architecture/modules.json) names each module's allowed dependencies, schema and exports. Three checks read it: `package.json` exports with TypeScript references, `pnpm check:graph` (dependency-cruiser) for the files, `pnpm check:policy` ([check.ts](../../tools/architecture/check.ts)) for each import as written. A relative path into another package is refused even if it leads to a public file.

## What may import what

| Place | Rule |
| --- | --- |
| `apps/api/src/app.ts` | Creates Fastify, builds the services with the public factories and injects configuration |
| `apps/api/src/routes/<owner>/<method>.route.ts` | Types of Fastify and of its owner, helpers from `errors.ts` and `pricing.ts`. The generated registry supplies the method |
| `packages/*/src/index.ts` | Named exports from `contracts/<Name>.ts` and `infrastructure/create<Name>.ts`, each called like its file |
| `contracts` | Its own contracts |
| `domain`, `operations/<method>/decision.ts` | Its own domain and types of its own contracts. No I/O |
| `operations/<method>/execute.ts` | Its own domain, types of its own contracts and of allowed neighbours, the decision in its folder. Everything else comes in as an argument |
| `operations/<method>/postgres.ts` | Types of Kysely, its own contracts, domain and operation. The factory gives it the connection |
| `infrastructure` | The factory opens the module's own pool and binds operations to adapters. It may use public types of allowed neighbours |
| `tests` | Its own files, Vitest, the public API of allowed modules. Tests with raw SQL stay in `tools/db` |

A neighbour comes in as a type, `import type { Billing } from '@app/billing'`, and the service from `app.ts`. Never call `createBilling` in another module.

## Codes

Each message names the place and the repair. What the codes are about:

| Code | About |
| --- | --- |
| ARCH-001, 002, 003, 004 | Private or relative path, forbidden direction, cycle, import that does not resolve after a clean install |
| ARCH-005, 006 | I/O in domain or contracts, an operation that imports its adapter or another operation |
| ARCH-007, 008, 009 | Library that is not allowed, file or module in the wrong place, exports that differ from the registry |
| ARCH-010, 011, 012, 013 | Database outside the adapter, dynamic loading, environment or network outside the app, a route that takes more than its method and plain data |
| ARCH-014 | A module connected only in part. Finish the named step of [new module](new-module.md) |
| DB-002, 003 | Number, owner, transaction or registration of a migration. Schema or raw query outside the factory's `withSchema` |
| ROUTE-001, 002 | Form of a route file or an outdated registry. Difference between contract, trace and running Fastify |
| MAP | Card, method, path or scenario ID without its literal test title, or an HTTP test that was skipped |
| FLOW-001 to 004 | `pnpm flow POST /orders` finds no single route, cannot read the sources, breaks off, or `POST /orders` lost a port or a write. Dynamic registration, plugins, `api.route({...})`, DI containers and raw SQL are not understood |
| QUALITY-003, 004, 005 | Swallowed error. Invalid amount turned into zero. A comment in the code: say it with a name, a smaller function or a test |
| TS-004, 005, HARNESS-001 | Silenced diagnostic, cast instead of a check, loosened compiler settings |
| TEST-001, 002 | A change of logic that no unit test notices, or a package whose rules no unit test runs. Only the text of an error message does not count |

## Extend the project

- **Module.** Follow [new module](new-module.md). `check:policy` is content with a route of its own instead of unit tests, `check:survivors` is not: a package whose rules no unit test runs fails with `TEST-002`.
- **Library or new I/O.** The list is closed. Allow it only for the layer that needs it, in `edge` of `check.ts`, with a case that must fail. This is a policy change: it needs its own explicit task, a reason and a regression test.
- **Duplicates.** A clone in production code fails from 8 lines and 70 tokens. Shorter ones and the same rule written differently pass. In separate business contexts ask first whether the rule really has one owner.
- **Entry point.** Knip starts from `server.ts` and `demo.ts`. After adding another check `knip.json` with `pnpm exec knip --production --debug`.
- **Configuration.** The policy check reads `package.json`, `tsconfig.json` and the registry as JSON without comments.

The checks are strict on purpose and may refuse correct code. Then write it differently. They do not find every hidden default or business error and do not isolate the process.
