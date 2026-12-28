---
name: write-tests
description: Prepare executable examples in high-risk CASES or add approved behavior tests in standard BUILD.
---

# Test behavior

A request only to investigate a mutant ends with findings. Adding or changing product tests is product work even when production code stays unchanged. For product edits, follow `.agents/skills/factory/SKILL.md` first. Wait for the user's approval of SPEC and the review of PLAN. For standard changes follow these steps in BUILD.

For HTTP use stable case IDs as the first token of literal t.test titles and bind the selected examples using `docs/agents/high-risk.md`. Include independent before/after observations when no write is allowed. Give an additional control a plain title without a new ID, because its card row could only be added in BUILD.

For high risk prepare all examples of the approved PLAN and no others in CASES, except unit tests of a package that does not exist yet (`create-module`). Give each a distinct literal test name and map it to an AC and slice in CASES.md. Keep production and test infrastructure unchanged. Stage only intended tests under `packages/<module>/tests/*.test.ts` or `tools/db/http.test.mjs`. Run `pnpm factory red <id>`, inspect the failure and follow factory for independent review before implementation. Keep approved tests unchanged in BUILD. Reopen CASES if a reviewed test needs correction.

1. Take the expected result from an approved AC. Use the code only to find cases. If no AC decides the result, stop and return to SPEC.
2. Name the wrong implementation the test rejects and choose an input where right and wrong give different results. If an existing test already rejects it, add nothing.
3. Assert what the caller can observe, such as the exact result or error, saved rows and data sent on. Select domain tests for pure rules, application tests with a small fake for orchestration, and the disposable PostgreSQL suite for actual grants and constraints.
4. Cover the boundary below, at and above each threshold. For these monetary inputs, exercise 0, 1, 2_147_483_647, 2_147_483_648, a fractional value and an unsafe integer.
5. For an order retry, compare the amounts and identifiers sent to billing and the final record counts. Check the case where a reused identifier carries a different amount.
6. Demonstrate that the test fails for the intended defect. Confirm the green result during BUILD. Prevent test doubles from replacing the behavior being verified.
7. For a surviving mutant, inspect the precise changed expression. Add an input and assertion that distinguishes the behavior. Record equivalent mutations separately without lowering a threshold.

After implementation run `pnpm test`, `pnpm test:db` for persistence, and `pnpm test:mutation` when evaluating domain mutation coverage.
