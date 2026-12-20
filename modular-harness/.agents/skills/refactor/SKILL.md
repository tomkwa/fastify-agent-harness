---
name: refactor
description: During factory BUILD, restructure approved business code without changing public behavior or layering.
---

# Refactor safely

Product refactors follow the same review process even when behavior stays the same. For product edits, follow `.agents/skills/factory/SKILL.md` first. Use the steps below in BUILD after the user separately approves the reviewed SPEC and PLAN.

Run `pnpm impact <owner> <symbol>` first. Follow `trace-impact` to check indirect consumers and stale results. Use the same search after the change.

1. Trace callers from the package entry to the implementation and compare the affected public contracts. Capture current behavior, including failures and retries, in focused tests.
2. Make one coherent structural change. Keep I/O in adapters and deterministic rules in the domain. Use the existing owner for shared behavior.
3. Move callers to the replacement, including indirect consumers in the demo app. Remove superseded helpers, exports and unused dependencies once callers have moved.
4. Compare the public surface and affected graph before and after the edit. Keep schema, DTO and dependency direction stable unless explicitly changing them.
5. Check whether a test is the only remaining consumer of obsolete production code. Preserve independent behavioral coverage as you retire obsolete implementation tests.

Run `pnpm test`, `pnpm check:architecture`, `pnpm check:dead` and `pnpm check:duplicates`. Review the final diff for unrelated edits.
