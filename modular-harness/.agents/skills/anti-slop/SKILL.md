---
name: anti-slop
description: Clean up a change that introduces redundant fallbacks, duplicate logic, dead helpers, weak error handling, unsafe casts or unnecessary abstractions.
---

# Inspect change quality

For review only, report findings without creating a branch or editing. For product cleanup, follow `.agents/skills/factory/SKILL.md` and apply fixes in BUILD after the user separately approves the reviewed SPEC and PLAN.

Follow `trace-impact` before consolidating similar logic. Check the existing validator and the owning contract. Use Knip and source search for deletion decisions.

1. Inspect changed files and new untracked files. Search for the behavior by operation, error text and data shape. Compare candidates with the same business owner before extracting anything.
2. Remove unreachable helpers and obsolete exports. Check production reachability as well as tests. Investigate dynamic entry points before deleting a reported file.
3. Trace defaults back to the contract. For a monetary field, reason separately about missing, zero, negative and invalid values. Reject invalid input at the boundary. Keep a fallback only when a passing test describes its intended behavior.
4. Replace unsafe assertions and ignored promises with narrowing and explicit error handling. Treat a caught database failure as a failure unless the contract defines a recoverable case.
5. Review duplicate blocks in context. Keep independent domain rules separate when their meaning differs. Remove pass-through wrappers when they serve no boundary or behavior.

Run `pnpm check:lint`, `pnpm check:dead`, `pnpm check:duplicates` and `pnpm test`. Report unresolved findings with a concrete reason.
