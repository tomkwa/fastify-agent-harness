# PostgreSQL, rights and migrations

`pnpm demo` and `pnpm test:db` start their own PostgreSQL on a random local port and remove it afterwards, whatever `ORDERS_DATABASE_URL` and `BILLING_DATABASE_URL` say in your shell. Run them as an ordinary system user, PostgreSQL refuses root.

## Rights

| Module | Table | Owner without login | Login of the app |
| --- | --- | --- | --- |
| orders | `orders.orders` | `orders_owner` | `orders_app` |
| billing | `billing.invoices` | `billing_owner` | `billing_app` |

- A login may read and insert in the tables of its own schema and use its sequences. No `UPDATE`, no `DELETE`, no new tables, no other schema even by full name, no other role.
- New objects belong to the role that runs the DDL. So every migration sets `SET LOCAL ROLE` inside its transaction. Only then do the default rights in `db/00-roles.sql` reach later tables and sequences.
- The app process knows both URLs, the rights bind only the login in use. Untrusted code needs its own process and secrets.

`pnpm test:db` tries every login on every table of every other module, taken from the registry and the migrated database. A forbidden operation must fail with exactly SQLSTATE `42501`. A wrong password, a missing table, a syntax error, a module without a table or a table outside the module schemas fails the test. At the end it lists every right beyond `SELECT` and `INSERT` in the own schema, also for a single column or through `PUBLIC`. Enter an approved exception as an exact row of the expected `excess` in [test.mjs](../../tools/db/test.mjs). The other refusals stay in force.

## Change the schema

1. Add the next number, at least three digits, in `db/migrations/<module>/`, written like the existing files: `BEGIN`, `SET LOCAL ROLE <module>_owner`, `COMMIT`.
2. Add its path to `db/compose-init.sql` for new volumes. The tests run the files of a folder by name, after the modules it depends on.
3. Update the Kysely types and run `pnpm test:db`. A new module also needs the role and Compose steps of [create-module](../../.agents/skills/create-module/SKILL.md#add-a-module).
4. An existing database gets only the new migration, with an account that may switch to the owner, first on a copy with data. `db/00-roles.sql` creates roles for the whole cluster: run it once, on a new development database. Never run an untrusted migration as administrator of a database that stays.

## Roll out a migration

The example is [002](../../db/migrations/orders/002-order-discount.sql), for a database that has only 001. It locks and rewrites the whole table, and the old code does not fill the new required columns, so it needs a pause in writes.

1. Rehearse on a copy of the data. Stop the traffic, let running requests finish and make a backup that can be restored.
2. Run once `psql -v ON_ERROR_STOP=1 -f db/migrations/orders/002-order-discount.sql` against the right database, with an account that may switch to `orders_owner`.
3. Start the new version and repeat an order from before the migration, here with discount 0. Then let the traffic back.

Before that you can go back to the matching old app and the backup. Once new orders came in, keep them and reconcile the writes before you restore. The old app alone cannot write to the new table.

## A local database that stays

With Docker Compose v2, a new Compose project and port 55432 free, all in one Bash session:

```sh
DB_ENV="$(mktemp)"
printf 'POSTGRES_PASSWORD=%s\nORDERS_PASSWORD=%s\nBILLING_PASSWORD=%s\n' \
  "$(openssl rand -hex 24)" "$(openssl rand -hex 24)" "$(openssl rand -hex 24)" > "$DB_ENV"
( set -a; . "$DB_ENV"; docker compose up -d --wait db )
pnpm exec tsc -b
( . "$DB_ENV"
  ORDERS_DATABASE_URL="postgresql://orders_app:${ORDERS_PASSWORD}@127.0.0.1:55432/starter" \
  BILLING_DATABASE_URL="postgresql://billing_app:${BILLING_PASSWORD}@127.0.0.1:55432/starter" \
    node apps/api/dist/demo.js )
docker compose --env-file "$DB_ENV" down
```

`down` keeps the data. Only an empty volume takes the passwords, so later starts need the same file. Keep it outside the repository and tell the user where it is.
