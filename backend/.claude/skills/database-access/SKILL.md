---
name: database-access
description: During factory BUILD, implement approved Kysely queries, repositories or connection pools with PostgreSQL role isolation.
---

# Access data

For a query investigation, report the existing behavior and stop. A persistence or SQL change is product work. For product edits, follow `.agents/skills/factory/SKILL.md` first. Use the steps below in BUILD once SPEC is approved by the user and PLAN by its reviewer.

1. Resolve the table owner in `tools/architecture/modules.json` and read `docs/agents/database.md`. The sample stores orders in `orders.orders` and invoices in `billing.invoices`.
2. Work in the owning package's `src/operations/<method>/postgres.ts`. Wire in `src/infrastructure/create*.ts`. Reuse its configured pool, Kysely type and adapter. Pass the appropriate URL from the API composition root. Keep migration and owner credentials outside the running app.
3. Use typed columns and bound parameters. Select the required fields, map to the domain shape, and check row counts where a missing update matters. Propagate unexpected failures and close resources on every exit.
4. For foreign data, call the public owner operation or request a reviewed projection. Avoid cross-schema SQL, role switching, widening the DB interface and interpolated query strings.
5. Exercise a real positive query using the runtime role. Check forbidden reads, writes and joins fail with SQLSTATE `42501`, even when typed queries are bypassed.

Run `pnpm check:architecture`, `pnpm check:types` and `pnpm test:db` against the disposable cluster.
