---
name: implement-feature
description: Start a backend feature or business bug fix in an existing module. Use before editing, even for plain-language requests, to determine the owner, inspect a local example and write a failing behavior test.
---

# Implement one behavior

## 1. Locate the owner before editing

If an HTTP route is involved, start with `trace-request` and rerun `pnpm test:http` after the change. Read `CONSTRAINTS.md` and `tools/architecture/modules.json`. Identify one observable behavior. Use the module that owns the data or invariant. Search existing public operations before proposing a new method. A prompt marker may supply the intended scope. Check it against the actual code.

| Request marker | Local command |
| --- | --- |
| `[feature billing getInvoiceAmount]` | `pnpm brief billing getInvoiceAmount` |
| `[feature orders invoiceTotal billing]` | `pnpm brief orders invoiceTotal billing` |

If the current prompt already contains a matching generated brief, use it. Otherwise run `pnpm brief <owner> <method> [<dependency>]` before the context-loading step of `/build` or the first edit of a direct task. A plain-language request needs no marker. Derive the arguments from the requested behavior and repository. Use validated identifiers only.

If a dependency is rejected, check the owner and move coordination to the application entry point where appropriate. Preserve the registry. For a required new module, switch to `create-module`. For a missing public capability, implement the provider operation first as a separate tested step, then refresh the consumer brief.

## 2. Establish the contract

Read the Graphify hints before proposing a new validator or adapter. A symbol trace points to existing behavior. An example trace suggests a pattern only. For a changed operation, helper or cross-module contract, follow `trace-impact` and run `pnpm impact <owner> <symbol>` on an existing symbol. If the graph is stale, refresh it with an already installed extractor or use source search. Repeat after changing a provider and before preparing its consumer.

Open the relevant public contract, the nearest working application operation, its test and the files you expect to change. Check callers for existing behavior. Use `add-use-case` for a new operation, `module-integration` for a service dependency and `database-access` for persistence. Read only the procedures needed for this step.

Before the first change, state the owner, required input, expected output, failure behavior, an existing pattern to follow and the first test name. Reuse an existing operation if it satisfies the contract. Resolve any ambiguity that changes observable behavior.

For example, the invoice amount belongs to billing. A request to expose it through orders may need a billing method first. Use an injected billing port in orders. Define the outcome for a missing invoice explicitly. Never infer that a missing invoice is worth zero.

## 3. Prove one path at a time

1. **Red.** Write one acceptance test in the owning module. Run `pnpm exec vitest run <test-file>`. Verify it fails for the requested behavior. Resolve unrelated setup, import or configuration errors first.
2. **Green.** Implement the smallest change that satisfies the test. Keep new methods on the existing public contract and factory. Keep storage private. Rerun the same test.
3. **Refactor.** Check for redundant helpers and duplicated business decisions. Run `pnpm check:fast` and the focused test. Repeat for an edge case or a rejected input. Use `pnpm check:architecture` when dependencies change.
4. **Finish.** Run `pnpm check:task` before closing the task or committing with authorization. Run `pnpm test:db` when changing persistence or grants. Report evidence for the initial failure and successful fix. Preserve failures you could not resolve.

## References by decision

Read the one section selected by the brief. Consult additional sections only for a specific decision.

| Decision | Reference |
| --- | --- |
| Which local files to load | `docs/addy/skills/context-engineering/SKILL.md` |
| How to express a public contract | `docs/addy/skills/api-and-interface-design/SKILL.md` |
| How to split the next change | `docs/addy/skills/incremental-implementation/SKILL.md` |
| What the failing test should prove | `docs/addy/skills/test-driven-development/SKILL.md` |

These are references. Follow local constraints and the authorized task. Do not install upstream hooks, initiate automatic execution, commit or push solely because an example suggests it.
