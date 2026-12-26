---
name: add-migration
description: Implement a reviewed PostgreSQL migration during factory BUILD and test runtime access and denials.
---

# Change a schema

Even SQL-only and grant changes go through factory. During design inspect ownership and rollout risks without changing migration files. For product edits, follow `.agents/skills/factory/SKILL.md` first. Use the steps below in BUILD once SPEC is approved by the user and PLAN by its reviewer.

1. Inspect `db/`, `tools/db/` and `docs/database.md`. Identify the owner, runtime login and existing deployment conventions. Work on a fresh isolated database for verification.
2. Add a numbered forward SQL change under `db/migrations/<owner>/`. Wire it into `db/compose-init.sql` and verify discovery in the disposable runner under `tools/db/`. Inspect `db/00-roles.sql` before changing privileges. Preserve previously applied migrations. Keep DDL scoped to the owner schema. Declare each new table with `documents.is_document`, `is_part` or `is_no_document`, and grant `UPDATE` only on the columns a save changes.
3. Create objects as the owning role so its default privileges apply. Verify table and sequence privileges where relevant. Keep runtime logins out of owner roles. Check existing objects separately from future objects.
4. Update the typed Kysely shape, the look and the `excess` list in `tools/db/test.mjs`. For changed constraints, test the transition with representative existing rows and document deployment order and recovery. Flag any irreversible operations explicitly.
5. Add test coverage for own-role success and foreign-role denial, including a direct query to the new object. A missing table or malformed query is an invalid denial test.

Run `pnpm test:db`, `pnpm check:types` and `pnpm check`. Use the disposable test cluster, never a developer's persistent database.
