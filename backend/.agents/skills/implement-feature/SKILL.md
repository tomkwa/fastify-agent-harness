---
name: implement-feature
description: Implement one task in factory BUILD once SPEC is approved by the user and PLAN by its reviewer. Identify its owner, inspect a local example and test the behavior first.
---

# Implement one behavior

This is a BUILD procedure for the main agent. A delegated reviewer stays read-only and returns only the assigned ticket and verdict. Questions, investigations, review only and documentation only stay within their scope, without a new branch or implementation. A scenario card in `docs/features/` is not documentation-only (AGENTS.md).

For any product request, including a plain-language feature, domain fix, test or SQL change, start or resume `.agents/skills/factory/SKILL.md` first. Use this procedure only when `pnpm factory status <id>` lists `spec` and `plan` as passed. For high risk also require CASES in the passed stages. A brief, marker or request to implement cannot approve either document.

## 1. Locate the owner before editing

If an HTTP route is involved, start with `trace-request` and rerun `pnpm test:http` after the change. Read `tools/architecture/modules.json`. Identify one observable behavior. Use the module that owns the data or invariant. Search existing public operations before proposing a new method. A prompt marker may supply the intended scope. Check it against the actual code.

| Request marker | Local command |
| --- | --- |
| `[feature billing getInvoiceAmount]` | `pnpm brief billing getInvoiceAmount` |
| `[feature orders invoiceTotal billing]` | `pnpm brief orders invoiceTotal billing` |

Use a matching current brief or run `pnpm brief <owner> <method> [<dependency>]` before editing. Derive the arguments from the approved task and repository. Use validated identifiers only.

If a dependency is rejected, check the owner and move coordination to the application entry point where appropriate. Preserve the registry. Run the corrected brief before you edit. For a required new module, switch to `create-module`. For a missing public capability, implement the provider operation first as a separate tested step, then refresh the consumer brief.

For HTTP, use the operation recipe in `docs/agents/operations.md`. Inspect the customer scenario with `pnpm card METHOD /path`, or the nearest related route when adding one. Compare expected access to the actual SQL and supplied ports. Start from the smallest supported interface.

## 2. Establish the contract

Read the Graphify hints before proposing a new validator or adapter. A symbol trace points to existing behavior. An example trace suggests a pattern only. For a changed operation, helper or cross-module contract, follow `trace-impact` and run `pnpm impact <owner> <symbol>` on an existing symbol. If the graph is stale, refresh it with an already installed extractor or use source search. Repeat after changing a provider and before preparing its consumer.

Open the relevant public contract, the nearest working application operation, its test and the files you expect to change. Check callers for existing behavior. Use `add-use-case` for a new operation, `module-integration` for a service dependency and `database-access` for persistence. Read only the procedures needed for this step.

Before the first change, state the owner, required input, expected output, failure behavior, an existing pattern to follow and the first test name. Reuse an existing operation if it satisfies the contract. Resolve any ambiguity that changes observable behavior.

For example, the invoice amount belongs to billing. A request to expose it through orders may need a billing method first. Use an injected billing port in orders. Define the outcome for a missing invoice explicitly. Never infer that a missing invoice is worth zero.

## 3. Prove one path at a time

1. **Red.** Follow `write-tests`. For standard risk write one acceptance test in the owning module and run `pnpm exec vitest run <test-file>`. At high risk use the approved CASES examples and their recorded RED unchanged. Verify the failure concerns the requested behavior. Resolve unrelated setup, import or configuration errors first.
2. **Green.** Implement the smallest change that satisfies the test. Take the first that works: leave it out, use what the module already has, let TypeScript, the route schema or PostgreSQL enforce it, use an installed package, write it. Call things directly. Add no wrapper that only passes a call on, no option with a single value, no guard or fallback for a case that the types, the schema or the database already exclude, no export without a user and nothing for later. Keep what protects data and uptime: validation in each module's public methods, database constraints, locks and transactions, and an answer to a failed dependency or a dropped connection. State each rule once, with its owner. Keep new methods on the existing public contract and factory. Keep storage private. Rerun the same test.
3. **Refactor.** Reread your own diff and delete every line that no AC, caller or failure you have shown needs. Merge duplicated business decisions. Someone new should follow one request from the route to the saved row without jumping back. Run `pnpm check:fast` and the focused test. Cover an edge case or a rejected input. Use `pnpm check:architecture` when dependencies change.
4. **High risk only.** Stage the complete intended change so far by explicit path. For default high risk, run `pnpm factory slice <id> T1 http 'exact title from Proof T1'`. Use unit slices only for legacy plans without Proof rows. Follow PLAN from T1 through Tn. Check the named case actually ran and passed before advancing. After final corrections repeat the last slice. A change to a reviewed test requires a return to CASES, baseline RED, independent approval and all slices again.
5. **Finish.** Run `pnpm check:task` before closing the task or committing with authorization. If later slices still have expected failures, record them and defer full completion until all pass. Run `pnpm test:db` when changing persistence or grants. Report evidence for the initial failure and successful fix. Preserve failures you could not resolve.

## References by decision

Read the one section selected by the brief. Consult additional sections only for a specific decision.

| Decision | Reference |
| --- | --- |
| Which local files to load | `docs/addy/skills/context-engineering/SKILL.md` |
| How to express a public contract | `docs/addy/skills/api-and-interface-design/SKILL.md` |
| How to split the next change | `docs/addy/skills/incremental-implementation/SKILL.md` |
| What the failing test should prove | `docs/addy/skills/test-driven-development/SKILL.md` |

These are references. Follow local constraints and the authorized task. Keep research samples out of product code. Do not install upstream hooks, initiate automatic execution, commit or push solely because an example suggests it.
