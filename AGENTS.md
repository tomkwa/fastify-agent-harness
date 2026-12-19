# Working in this repository

Use Node 24 and pnpm from the repository root. Read [CONSTRAINTS.md](CONSTRAINTS.md)
before writing code. Start with `git status --short` when Git is available.
Preserve unrelated work and keep the diff focused.

## HTTP investigations and changes

For a request to explain or change an endpoint, start with [trace-request](.agents/skills/trace-request/SKILL.md).
Read a matching injected route report or run `pnpm flow` then `pnpm flow <METHOD> </path>` before editing.
For example, a prompt beginning with `[flow POST /orders]` triggers the report in supported clients.
Follow the actual factory bindings in source and use `pnpm test:http` for runtime evidence.
For read-only questions, stop once the evidence answers the request.

## Before the first edit

For any request to add, change or fix business behavior, including plain-language
requests, start with [implement-feature](.agents/skills/implement-feature/SKILL.md).
Identify the owner of the business rule, the operation and any direct dependency.
Use the matching injected brief or run `pnpm brief <owner> <method> [<dependency>]`.
Do this before step 2 of an upstream `/build` task, or immediately for a direct request.
The optional prompt marker is `[feature <owner> <method> [<dependency>]]`.
Examples are `[feature billing getInvoiceAmount]` and `[feature orders invoiceTotal billing]`.

Use Graphify pointers to open the existing domain rule and adapter in the owner's
package. For a changed symbol, refactor or contract change, use `trace-impact`
and run `pnpm impact <owner> <symbol>` before editing. Check injected ports in source.
A missing or stale graph calls for current source search or `pnpm graph:refresh`
when already configured. Never grant a dependency based on a graph edge.

Read the indicated contract, nearest example and tests. State the expected success
and failure, then write a failing acceptance test before implementation.
For other tasks, go straight to the matching local procedure below.

## Boundaries

- Check `tools/architecture/modules.json` first. The sample dependency is
  `@app/orders` → `@app/billing`. In application code, import the public type
  from the package root and invoke the injected service.
  Cross-package relative imports, deep imports and private type imports are forbidden.
- Use explicit named exports in `src/index.ts`. Keep repositories and clients private.
  Business rules live in `domain`, public shapes in `contracts`, orchestration in
  `application` and database adapters in `infrastructure`.
- Compose the modules in `apps/api/src/app.ts`. Only the owning adapter queries
  its schema. Keep credentials out of source, logs and test snapshots.
- When a check fails, repair its cause. Keep invariants, existing tests and
  enforcement intact. Changes to policy require an explicit policy task and
  regression tests. Never use a suppression or a cast to hide a failure.

## Procedures

| Task | Skill |
| --- | --- |
| Inspect a Fastify endpoint and follow persistence | `trace-request` |
| Start a business behavior change or bug fix | `implement-feature` |
| Locate callers, existing rules and tests before a change | `trace-impact` |
| Register a new business capability | `create-module` |
| Implement an operation in an existing module | `add-use-case` |
| Call another module | `module-integration` |
| Implement a query or persistence adapter | `database-access` |
| Evolve a database schema | `add-migration` |
| Restructure existing behavior | `refactor` |
| Remove duplication or redundant code | `anti-slop` |
| Add behavioral tests or investigate a surviving mutant | `write-tests` |
| Resolve a boundary violation | `fix-architecture` |
| Inspect a change and report risks | `review-change` |

## Finish

Run focused tests and `pnpm check:fast` during implementation. Run
`pnpm check:task` before marking a task complete or making an authorized commit.
Add `pnpm test:db` for persistence changes and `pnpm test:harness` for guardrail changes.
Report the exact commands, remaining failures and untested paths.
Do not install extra agent hooks, auto-commit or run `/build auto` implicitly.
See `docs/skills.md` for client setup.
