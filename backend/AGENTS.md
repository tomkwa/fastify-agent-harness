# Working in this repository

Use Node 24 and pnpm from the repository root. Read [CONSTRAINTS.md](CONSTRAINTS.md)
before writing code. Start with `git status --short` when Git is available.
Preserve unrelated work and keep the diff focused.

## Default chat behavior

Read the request for intent. Answer in the user's language. Never require commands, a skill name, a branch name or a slug from the user.

1. If you are a delegated reviewer, perform only your assigned read-only review and return the ticket and verdict. Never start the author workflow or delegate again.
2. Questions, "how would you", exploration, estimates, reviews, and documentation-only requests stay within that scope. Do not initialize Git, start a feature or change product files for them. Their pull request skips factory only within the [documentation exemption](docs/factory-loop.md#zmiany-tylko-w-dokumentacji). **A scenario card in `docs/features/` is not documentation-only:** the CI `factory` job refuses it without a feature, so change it through an ordinary feature (rule 3), like any path outside the exemption. If the user asks only for a proposal, stop there. A hypothetical or quoted command is not a request to execute it.
3. **Every product change starts with [factory](.agents/skills/factory/SKILL.md) in this chat.** Read and execute that file immediately, even when no slash command was used. Examples include "Zrób mi taki feature…", "Dodaj rabaty", "Chcę, żeby faktury miały termin płatności", "Napraw naliczanie rabatu" and "Add a new endpoint". This includes product tests, business bug fixes and schema changes. Naming a helper skill does not skip the decision gates. If the desired behavior is missing, ask one focused question before starting.
4. Resume an active feature on natural follow-ups, including "Akceptuję", corrections and questions. Check the branch and `pnpm factory status <id>` first. On “Kontynuuj” or “continue” also update main and run `git ls-tree --name-only main .features/`. A feature listed there is already merged, even if you are still on its branch and its status says `ready`. With no unmerged feature the request means the next part under `## Later PRs` in `.features/*/REFINE.md` on main. Look there before saying there is nothing to continue, then follow **Later PRs** in factory. Answer questions without advancing. Only the exact pending version can be approved. A broad request to build is never advance approval of SPEC. Keep that decision in the main chat.
5. The main agent runs the local tools, automatically delegates each review to a fresh subagent and waits for the response. In T3 Code, stay in the thread workspace and follow the delegation rules in factory. Settle every doubt with the user before SPEC. Do not write product code or tests until the user has approved SPEC and a reviewer PLAN. After that yes work alone as far as its `Delivery` line says, by default up to the merge, and report at the end, as factory describes. When work is blocked, report the actual obstacle. Never substitute self-review.
6. Use the seven standard stages for ordinary changes. Choose `high` for money, access, retries, partial writes, concurrency, migrations, data loss, ownership or public contract changes. After PLAN, high risk adds CASES. Write and stage only the approved plan’s examples as tests, run `pnpm factory red <id>` and obtain an independent CASES APPROVE before production edits.

`/factory` and `$factory` are optional shortcuts. See [chat setup](docs/factory-loop.md).

## HTTP investigations and changes

For any HTTP operation, read [the operation recipe](docs/operations.md). Use `pnpm card <METHOD> <path>` for an existing route or the closest related scenario. Do not copy a writing operation into a pure one.

For an ownership question, see [the system map](ARCHITECTURE.md). For repeats and failures, [customer scenarios](docs/features/orders.place.md) describe the expected results. Keep research samples out of product code.

For a request to explain or change an endpoint, start with [trace-request](.agents/skills/trace-request/SKILL.md).
Read a matching injected route report or run `pnpm flow` then `pnpm flow <METHOD> </path>` before editing.
For example, a prompt beginning with `[flow POST /orders]` triggers the report in supported clients.
Follow the actual factory bindings in source and use `pnpm test:http` for runtime evidence.
For read-only questions, stop once the evidence answers the request.

## Before implementation

Only in an approved BUILD, use [implement-feature](.agents/skills/implement-feature/SKILL.md).
Identify the owner of the business rule, the operation and any direct dependency.
Use the matching injected brief or run `pnpm brief <owner> <method> [<dependency>]`.
Do this before implementing the first task.
The optional prompt marker is `[feature <owner> <method> [<dependency>]]`.
Examples are `[feature billing getInvoiceAmount]` and `[feature orders invoiceTotal billing]`.

Use Graphify pointers to open the existing domain rule and adapter in the owner's
package. For a changed symbol, refactor or contract change, use `trace-impact`
and run `pnpm impact <owner> <symbol>` before editing. Check injected ports in source.
A missing or stale graph calls for current source search or `pnpm graph:refresh`
when already configured. Never grant a dependency based on a graph edge.

Read the indicated contract, nearest example and tests. State the expected success
and failure. Write the failing acceptance test in standard BUILD or high-risk CASES.
In high-risk BUILD keep reviewed tests fixed and verify each planned slice in order.
For other tasks, go straight to the matching local procedure below.

## Boundaries

- Check `tools/architecture/modules.json` first. The sample dependency is
  `@app/orders` → `@app/billing`. In an operation or factory, import the public type
  from the package root and invoke the injected service.
  Cross-package relative imports, deep imports and private type imports are forbidden.
- To add a module, follow [Add a module](.agents/skills/create-module/SKILL.md#add-a-module)
  in order. The tools derive modules from the registry. `pnpm check` flags missing connections such as roles, migrations and route contracts.
- Use explicit named exports in `src/index.ts`. Keep repositories and clients private.
  Shared rules live in `domain`, public shapes in `contracts`. For one behavior use
  `operations/<method>/execute.ts`, optional `decision.ts` and `postgres.ts`. Wire in `infrastructure`.
- Save only through `@app/documents`, as in [the note example](docs/operations.md#operacja-która-zapisuje).
- Compose the modules in `apps/api/src/app.ts`. Only the owning adapter queries
  its schema. Keep credentials out of source, logs and test snapshots.
- When a check fails, repair its cause. Keep invariants, existing tests and
  enforcement intact. Changes to policy require an explicit policy task and
  regression tests. Never use a suppression or a cast to hide a failure.

## Procedures

| Task | Skill |
| --- | --- |
| Coordinate a feature from idea through reviewed PR | `factory` |
| Record an idea with its beneficiary and measurable goal | `idea` |
| Compare alternatives and clarify product choices | `refine` |
| Write testable acceptance criteria and resolve ambiguous outcomes | `spec` |
| Prepare a bounded implementation plan for an approved specification | `plan` |
| Implement the approved plan after all required reviews, including high-risk CASES | `build` |
| Review the complete factory diff against the plan and specification | `review` |
| Carry the reviewed pull request until its checks pass | `ship` |
| Inspect a Fastify endpoint and follow persistence | `trace-request` |
| Implement one approved task or bug fix during BUILD | `implement-feature` |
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
