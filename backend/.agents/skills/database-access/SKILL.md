---
name: database-access
description: During factory BUILD, implement approved Kysely queries and document saves with PostgreSQL role isolation.
---

# Access data

For a query investigation, report the existing behavior and stop. A persistence or SQL change is product work. For product edits, follow `.agents/skills/factory/SKILL.md` first. Use the steps below in BUILD once SPEC is approved by the user and PLAN by its reviewer.

1. Resolve the table owner in `tools/architecture/modules.json` and read `docs/database.md`. The sample stores orders in `orders.orders` and invoices in `billing.invoices`.
2. Work in the owning package's `src/operations/<method>/postgres.ts` with the `tx` you are given. Wire in `src/infrastructure/create*.ts` through `open`, `create` and `save` of `@app/documents`, as in [the note example](../../../docs/operations.md#operacja-która-zapisuje). Only that package connects to the database. Keep migration and owner credentials outside the running app.
3. Use typed columns and bound parameters. Select the required fields and map to the domain shape. The look returns everything a person decides on. Name a second document with `with` and check the rule on `others`. Propagate unexpected failures.
4. For foreign data, call the public owner operation or request a reviewed projection. Avoid cross-schema SQL, role switching, widening the DB interface and interpolated query strings.
5. Exercise a real positive query using the runtime role. Check forbidden reads, writes and joins fail with SQLSTATE `42501`, even when typed queries are bypassed.

Run `pnpm check:architecture`, `pnpm check:types` and `pnpm test:db` against the disposable cluster.
