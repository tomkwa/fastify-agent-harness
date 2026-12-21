---
name: module-integration
description: During factory BUILD, connect modules through approved public operations and test failures and retries.
---

# Connect modules

Inspect contracts during planning. Adding a provider operation or a contract test is product work. For product edits, follow `.agents/skills/factory/SKILL.md` first. Use the steps below in BUILD after the user separately approves the reviewed SPEC and PLAN.

Check both halves of an existing integration with `trace-impact`. For example, inspect `pnpm impact billing issue`, then `pnpm brief orders place billing` and verify the injected call in the orders source.

1. Inspect `tools/architecture/modules.json`, the target's `src/index.ts` and the composition in `apps/api/src/app.ts`. The current direction is orders → billing.
2. Search the target contract for the desired operation. Only type imports through the authorized package root are allowed in execute.ts and the factory. For billing, use the narrow Issue callback. Pass payableCents from the pricing domain. Map the verified price to the public Billing DTO only in createOrders.
3. If functionality is missing, add an operation and a contract test in the owning module. If the public API change is approved, use an explicit re-export in its public entry and update the symbol allowlist in the registry. Keep DB clients, query builders, repository interfaces and private files inside the owner.
4. If the edge would close a cycle, move coordination into the composition layer or use an existing event mechanism. A new approved dependency requires registry, manifest and project reference changes together.
5. Exercise a successful call, a failed dependency and a retry. Check the persistent result of the retry. Separate connections permit partial writes, so document the reconciliation behavior.

Run `pnpm check:architecture`, `pnpm test` and `pnpm test:db`.
