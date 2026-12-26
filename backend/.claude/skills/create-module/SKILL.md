---
name: create-module
description: During factory BUILD, register an approved business module and verify its boundaries.
---

# Register a module

Decide ownership, dependencies and data isolation during design. Defer scaffolding and registry changes to BUILD. For product edits, follow `.agents/skills/factory/SKILL.md` first. Use the steps below in BUILD once SPEC is approved by the user and PLAN by its reviewer.

Check the owning responsibility against the modules already listed in `tools/architecture/modules.json`. Extend an existing owner when only its internal behavior changes. Until step 1 is done, `pnpm brief` cannot target the new owner. Use the nearest existing owner as a pattern while planning.

## Add a module

The tools derive module paths and roles from the registry through `tools/architecture/modules.ts`. Keep that logic generic. Add the route contract and HTTP tests in step 6 for a new endpoint. Follow the steps in order. The examples below show diagnostics for missing connections.

1. **Register.** Add `modules.<name>` (lowercase ASCII letters, digits and underscores, starting with a letter, at most 57 characters) to `tools/architecture/modules.json` with `schema` equal to the name, `dependsOn` and the exact public names in `exports`, including one `create<Name>` factory. Skipped: `[ARCH-008] packages/<name> — Module <name> has a package but no entry`.
2. **Package.** Follow the shape of `packages/billing`: a private ESM manifest with the single `.` export, a strict `tsconfig.json`, `src/index.ts` with explicit named exports, sources under `src/{domain,contracts,operations,infrastructure}`. Match `dependsOn` with `workspace:*` dependencies and TypeScript references, and add `./packages/<name>` to the root `tsconfig.json`. Skipped: `[ARCH-008] tools/architecture/modules.json — Module <name> is registered but has no package`, or `[ARCH-014] tsconfig.json — … no project reference`.
3. **Roles.** In `db/00-roles.sql` create `<name>_owner NOLOGIN`, `<name>_app LOGIN`, the schema owned by `<name>_owner`, `GRANT USAGE` on it to `<name>_app` and the `ALTER DEFAULT PRIVILEGES` lines, as for the existing modules. In `db/01-documents.sql` grant `USAGE ON SCHEMA documents` to `<name>_owner`. Give `<name>_app` a password in `db/compose-init.sql` and pass `<NAME>_PASSWORD` in `compose.yaml`. Skipped: `[ARCH-014] db/00-roles.sql — Module <name> is not fully connected: missing CREATE ROLE …`.
4. **Migration.** Follow `add-migration`: `db/migrations/<name>/001-<topic>.sql` calls `documents.is_module('<name>')`, creates at least one table qualified with the module schema, declares every table and is listed in `db/compose-init.sql`. Skipped: `[DB-002] db/migrations/<name> — Module <name> has no migration directory`, or `[ARCH-014] … no CREATE TABLE <name>.<table>` / `… table … is outside schema <name>` / `… table … is not declared`.
5. **Compose.** Add `@app/<name>` to `apps/api/package.json` and its TypeScript references. Call `create<Name>(urls.<name>, …)` in `apps/api/src/app.ts`, close it on shutdown before the modules it uses, and read `<NAME>_DATABASE_URL` in `server.ts` and `demo.ts`. Skipped: `[ARCH-002] apps/api/package.json — Align dependencies …: @app/<name>`, `[ARCH-014] apps/api/src/app.ts — … does not call its create<Name> factory` or `… does not read <NAME>_DATABASE_URL`.
6. **User and tests.** Give the public type a user: a route `apps/api/src/routes/<name>/<method>.route.ts` with its entry `<name>.<method>` in `tools/routes/public.json`, a card `docs/features/<name>.<method>.md` and scenario tests in `tools/db/http.test.mjs`, then `pnpm routes:generate` and pass the service to `registerRoutes` in `app.ts`; or a module that depends on it. Test it with unit tests in `packages/<name>/tests/*.test.ts`, with the route's scenario tests, or both. Without its own route the package needs a unit test file to pass `check:policy`. Skipped: `[ARCH-014] packages/<name> — … no tests`, `[ARCH-014] apps/api/src/routes/<name> — … route <name>.<method> is not in the contract`, or `Unused exported types` for `packages/<name>/src/index.ts` in `pnpm check:dead`.
7. **Install.** Refresh the workspace lockfile with pnpm, so `@app/<name>` resolves. Skipped: `ARCH-004-unresolved` in `pnpm check:graph` and TS2307 in `pnpm check:types`.

Then run `pnpm check`, `pnpm test:db`, `pnpm test:http` and `pnpm test:harness`. With Graphify, refresh the index and restart a running graph watcher after registering a module.

In a high-risk feature, CASES can stage only tests that compile against the unchanged code. A package that does not exist yet cannot have unit tests there. Capture the new behavior in CASES through `tools/db/http.test.mjs` and a route, as in step 6. Add unit tests for the new package in a later feature. See [high-risk changes](../../../docs/high-risk.md#nowy-moduł).
