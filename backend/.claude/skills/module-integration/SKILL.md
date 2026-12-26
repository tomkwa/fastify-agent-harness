---
name: module-integration
description: During factory BUILD, connect modules through approved public operations and test failures and retries.
---

# Connect modules

Inspect contracts during planning. Adding a provider operation or a contract test is product work. For product edits, follow `.agents/skills/factory/SKILL.md` first. Use the steps below in BUILD once SPEC is approved by the user and PLAN by its reviewer.

Check both halves of an existing integration with `trace-impact`. For example, inspect `pnpm impact billing issue`, then `pnpm brief orders place billing` and verify the injected call in the orders source.

1. Inspect `tools/architecture/modules.json`, the target's `src/index.ts` and the composition in `apps/api/src/app.ts`. The current direction is orders → billing.
2. Search the target contract for the desired operation. Only type imports through the authorized package root are allowed in execute.ts and the factory. A read may be called directly. A write in another module runs only as an effect planned with `later`, as `issueInvoice` in createOrders. Pass payableCents from the pricing domain and map it to the public Billing DTO only there.
3. If functionality is missing, add an operation and a contract test in the owning module. If the public API change is approved, use an explicit re-export in its public entry and update the symbol allowlist in the registry. Keep DB clients, query builders, repository interfaces and private files inside the owner.
4. If the edge would close a cycle, move coordination into the composition layer or use an existing event mechanism. A new approved dependency requires registry, manifest and project reference changes together.
5. The provider recognises the number of the effect, because an effect may repeat. Exercise a successful call, a failed dependency that the background finishes, and an effect that ends `stuck`.

Run `pnpm check:architecture`, `pnpm test` and `pnpm test:db`.
