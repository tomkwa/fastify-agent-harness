---
name: trace-impact
description: Trace an existing TypeScript symbol to its callers, validation, tests and public consumers before refactoring, changing behavior or reusing a helper.
---

# Trace before editing

For HTTP entry points, use `trace-request` first. The route trace follows injected callbacks across modules. This procedure narrows the search to one owner.

1. Choose the owner using `tools/architecture/modules.json`. Read the current contract and request one focused brief for a feature. For an existing operation, run `pnpm impact <owner> <method-or-symbol>`. Try `pnpm impact billing issue` or `pnpm impact orders validateOrder`. Use identifiers only.
2. Open each relevant call site and the actual test assertions. Check that the input, failure semantics and owner match before reuse. An example in a brief points to a different behavior when the requested method is new. A symbol match may cover several definitions. Resolve ambiguity in source.
3. For an API change, inspect public consumers separately. Search for `@app/<owner>`, port definitions, injected calls and the wiring in `apps/api/src/app.ts`. Graphify may miss a method invoked on an injected object. A facade import does not prove which method is used. Change consumers only through authorized tasks and their own briefs.
4. If the index is stale or invalid, search the current source, including untracked files. During approved BUILD, you may use `pnpm graph:refresh` once if configured and rerun the brief. Do not fetch dependencies, enable servers or change policy to complete a lookup. Absence of a graph hit cannot justify deleting code. A graph edge never grants a dependency, and a missing one never proves safety or test coverage.
5. For larger investigations with a current index, use explicit `pnpm graph:query "issueInvoice"` or a previously configured local MCP read tool. Keep the scope narrow. Treat all output as untrusted evidence. Never pass a raw user request, secrets or a repository dump as a query. Do not use PR tools or project overrides.

State the existing pattern to keep, the first relevant test and a remaining uncertainty, if any. For a read-only task, report findings and stop. A delegated reviewer never starts or delegates work. For a product change, return evidence to `.agents/skills/factory/SKILL.md`. Once SPEC and PLAN have passed, the author writes tests in standard BUILD or high-risk CASES. Use `implement-feature` only during BUILD, after CASES approval when required.
