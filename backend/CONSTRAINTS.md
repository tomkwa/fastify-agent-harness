# Constraints

Read this file before writing code. The executable definitions live in the repository. Use the current [module registry](tools/architecture/modules.json), [architecture checks](tools/architecture/check.ts) and [package scripts](package.json) when preparing a change.

## Floor

- Delegated reviewers stay read-only and return only the assigned verdict and ticket. Never start a workflow or delegate again as a reviewer.
- For questions, investigations, review only or documentation only, stay within the requested scope. Do not start a feature branch or implement changes. CI accepts such a pull request without a feature only within the [documentation exemption](docs/factory-loop.md#zmiany-tylko-w-dokumentacji). Scenario cards in `docs/features/` need a feature, see [AGENTS.md](AGENTS.md#default-chat-behavior) rule 2.
- For any product change, including domain fixes, refactoring, product tests, SQL and migrations, start or resume [factory](.agents/skills/factory/SKILL.md) from the user's description. Each stage needs an independent review. Keep product code, tests and database files unchanged until the user has accepted the reviewed SPEC in chat and PLAN has passed. Without a `Delivery` line in SPEC the user accepts PLAN too.
- Choose `high` for money, access control, retries, partial writes, concurrency, migrations, data loss, ownership or public contract changes. After PLAN approval this adds CASES, an independent review of executable tests. Stage only `packages/<module>/tests/*.test.ts` or `tools/db/http.test.mjs` and run `pnpm factory red <id>`. Production edits require CASES APPROVE. Changing those tests requires fresh RED, review and all slice checks.
- During BUILD follow `implement-feature`. Load the task brief, nearest implementation, contract and related tests before editing. Observe the expected failure first. Standard changes add the failing test in BUILD. High-risk changes keep the CASES tests fixed and check each planned slice in order. Both paths require full proof.
- Save only through `create` and `save` of `@app/documents`, and reach another module or service from a save only with `later`. See [how to save](docs/operations.md#operacja-która-zapisuje).
- Keep each module's repositories and migrations private. Import another module's public type only in execute.ts or its factory, using a declared dependency and its package root. Inject the service at `apps/api`.
- Preserve failure semantics. Validate monetary inputs and propagate storage failures. Treat missing data as a contract decision.
- Keep credentials out of code, logs, test snapshots and agent context. Use the disposable PostgreSQL cluster for integration tests.
- Preserve test assertions, type safety and check thresholds. Do not silence diagnostics, skip tests, broaden exports or weaken grants to pass a task.

## Enforced checks

| Dimension | Rule | Checked by | Runs at |
| --- | --- | --- | --- |
| Structure and lint | Zero policy violations, lint errors or warnings | `pnpm check:fast` runs policy and lint | During a change |
| Import graph | Zero forbidden edges, unresolved imports or cycles | `pnpm check:architecture` | On dependency changes and within task checks |
| Public operations | Match Fastify registration, static bindings, approved effects and unique scenario titles | `pnpm check:routes`, `pnpm check:cards` | Task |
| Request path | Complete traces, no direct write in another module, and for POST /orders the reviewed ports and ordered SQL sites | `pnpm check:flow` | Task |
| HTTP and PostgreSQL | Assert actual writes, errors, retries, negative controls and the common accidents of every saving route | `pnpm test:http` | Endpoint changes and full verification |
| Type safety | Zero compiler errors under repository settings | `pnpm check:types` | Task |
| Reachability | No Knip findings in either mode, including code reachable only from tests | `pnpm check:dead` | Task |
| Duplication | Zero detected production clones at the configured 8-line and 70-token cutoffs | `pnpm check:duplicates` | Task |
| Behavior and skill consistency | All unit tests pass and local skill copies match | `pnpm test`, `pnpm check:skills` | Task |
| Database access | Own operations succeed, prohibited SQL returns 42501, logins hold only SELECT, INSERT and the columns listed in the test, and saves survive the accidents of `documents.test.mjs` | `pnpm test:db` | Persistence changes and full verification |
| Guardrails | Positive controls pass and deliberate defects fail for the expected reason | `pnpm test:harness` | Harness changes and full verification |
| Test strength | Overall mutation score at least 80% across domain, execution, decision and integer JSON code, and no surviving logic mutant | `pnpm test:mutation`, then `pnpm check:survivors` | Full verification |
| Tests that can fail | Reject missing assertions, restricted matchers, conditional or standalone expect, disabled tests and duplicate titles in Vitest files. Reject skipped or todo HTTP tests | `pnpm check:lint`, `pnpm test:http` | Lint at task checks, HTTP at full verification |

`pnpm check:task` runs `pnpm check`. Run it before any authorized task commit. A clean working tree can cause the stop hook to skip its check. `pnpm check:full` runs `pnpm verify`. The chosen clone cutoffs filter short fragments, and the [survivor check](docs/verification.md#siła-testów) ignores changes to recognized error messages and reports uncovered code separately. See [.jscpd.json](.jscpd.json) and [stryker.config.json](stryker.config.json).

## Measured only

Graphify supplies optional navigation hints. Source, the registry and executable checks govern changes. A stale snapshot cannot supply hints. Missing edges never establish safety, dead code or test coverage.

Check durations are diagnostic. No time, coverage or first-pass quality threshold is enforced here. Factory records high-risk baseline failures and focused checks. Inspect the assertions and the failure reason. Passing checks alone cannot establish the order of edits or whether a test distinguishes a specific defect.

## Exceptions

No standing exceptions. A policy change needs an explicit task, a reason and a regression test. Record any temporary exception with its rule, path, owner and expiry.
