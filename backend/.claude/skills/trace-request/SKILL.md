---
name: trace-request
description: Determine the real path of an HTTP request through Fastify, the injected module interfaces, adapters and SQL before changing or reviewing a backend operation.
---

# Trace a request before editing

This trace supplies evidence. A delegated reviewer inspects only the assigned material and never starts another workflow. For an HTTP change, the main agent starts or resumes `.agents/skills/factory/SKILL.md` and uses this trace during design.

1. Use the injected route context from a matching `[flow METHOD /path]` prompt or run `pnpm flow` to discover the literal routes, then `pnpm flow POST /orders` for the starter example. Add `--json` for structured evidence. Run `pnpm card <METHOD> <path>` for the customer examples, approved access and matching tests. See `docs/operations.md`. With an unknown route, inspect actual Fastify registration. Never invent missing links.
2. Follow the parent indices and open the indicated declarations and call sites. Confirm each contract, the factory that supplied it and the exact callback passed through it. Read-only inspection across owners does not expand authorized import paths. Explore the owner's existing public behavior with `pnpm brief <owner> <method> [<dependency>]` before a change.
3. Identify each SQL operation and which branches are conditional. Static code shows possible SQL. Under `create` or `save` the look reads, `write` changes and `later` runs after the commit, repeated in the background. Check actual schema permissions and the error path when a write fails. A successful response alone does not establish persistence.
4. When a current Graphify snapshot is available, use `pnpm graph:query "POST /orders"` if installed, or local MCP `query_graph` with that exact seed and depth 6. Six hops can end before SQL. For a known target use shortest_path with max_hops 16 or follow a second query from the discovered port (e.g. TS Billing.issue). Check inferred flow steps against source and the current compiler report. If stale, use the live TypeScript analysis. Never use a raw request body or a secret as a query.
5. For proof of execution run `pnpm test:http` on a disposable DB. Check the observed roles, tables, sequence, values and replay semantics. Use `pnpm test:db` for permission changes. State exactly what is observed, inferred or still unknown.

For a question, investigation or review, stop with the evidence. For a documentation-only task, limit changes to the requested text. Neither case needs a feature branch. A scenario card in `docs/features/` is not documentation-only (AGENTS.md rule 2). Return design evidence to the current factory stage. Once SPEC and PLAN have passed, establish the failing test in standard BUILD or high-risk CASES. Follow `implement-feature` only in BUILD, after CASES approval when required. Rerun the trace and `pnpm check:task`. Keep Fastify types inside apps/api. Do not edit the route invariant to conceal missing writes.
