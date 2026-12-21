---
name: create-module
description: During factory BUILD, register an approved business module and verify its boundaries.
---

# Register a module

Decide ownership, dependencies and data isolation during design. Defer scaffolding and registry changes to BUILD. Capture high-risk examples first in CASES using an existing boundary. For product edits, follow `.agents/skills/factory/SKILL.md` first. Use the steps below in BUILD after the user separately approves the reviewed SPEC and PLAN.

When using Graphify, keep the src and tests directories present, refresh the index and restart a running graph watcher after registering a module.

1. Check the owning responsibility against the modules already listed in `tools/architecture/modules.json`. Extend an existing owner when only its internal behavior changes.
2. Follow the shape of `packages/billing`. Create an ESM workspace under `packages/<name>` with a private manifest, TypeScript project, explicit root export and tests. Put source files under `src/{domain,contracts,operations,infrastructure}` and the public entry at `src/index.ts`.
3. Add `modules.<name>` (snake case starting with a letter, at most 63 characters) to the registry with `schema`, `dependsOn` and an exact list of public names in `exports`. Match internal package dependencies with `workspace:*` and TypeScript references. Check the resulting module graph for a reverse path. Keep each exported symbol intentional.
4. Compose the public factory in the API app. Each module in this starter has a migration directory. For persistence, follow `add-migration` and extend the isolated database setup and denial tests. Each module receives its own credentials.
5. Refresh the workspace lockfile with pnpm. Add a public behavioral test and a negative boundary test. Check that the old and new packages both resolve from a clean build.

Run `pnpm check:architecture`, `pnpm check:types`, `pnpm test:harness` and `pnpm check`. Run `pnpm test:db` when adding a schema.
