---
name: write-tests
description: Add Vitest behavior tests, database assertions, or targeted mutation coverage for a surviving Stryker mutant.
---

# Test behavior

1. Write down an observable contract and the defect the test should catch. Select domain tests for pure rules, application tests with a small fake for orchestration, and the disposable PostgreSQL suite for actual grants and constraints.
2. Cover the boundary below, at and above each threshold. For these monetary inputs, exercise 0, 1, 2_147_483_647, 2_147_483_648, a fractional value and an unsafe integer. Assert exact outputs or a specific failure.
3. For an order retry, compare the amounts and identifiers sent to billing and the final record counts. Check the case where a reused identifier carries a different amount.
4. Demonstrate that the test fails for the intended defect. Restore any temporary changes and confirm the green result. Prevent test doubles from replacing the behavior being verified.
5. For a surviving mutant, inspect the precise changed expression. Add an input and assertion that distinguishes the behavior. Record equivalent mutations separately without lowering a threshold.

Run `pnpm test`, `pnpm test:db` for persistence, and `pnpm test:mutation` when evaluating domain mutation coverage.
