# Existing behavior before implementation

Fastify | TypeScript Compiler API | static call sites and possible SQL branches
Read across modules for impact only. Keep imports on public contracts. Verify actual writes with pnpm test:http.
[0] POST /orders at apps/api/src/app.ts:78
[1 from 0] Orders.place at apps/api/src/app.ts:79 -> packages/orders/src/infrastructure/createOrders.ts:56 | contract packages/orders/src/contracts/Orders.ts:15 | wired createOrders at apps/api/src/app.ts:53
[2 from 1] placeOrder at packages/orders/src/infrastructure/createOrders.ts:56 -> packages/orders/src/application/placeOrder.ts:14 | + Graphify AST
[3 from 2] validateOrder at packages/orders/src/application/placeOrder.ts:19 -> packages/orders/src/domain/validateOrder.ts:3 | + Graphify AST
[4 from 2] discountedAmount at packages/orders/src/application/placeOrder.ts:20 -> packages/orders/src/domain/discountedAmount.ts:1 | + Graphify AST
[5 from 2] save at packages/orders/src/application/placeOrder.ts:21 -> packages/orders/src/infrastructure/createOrders.ts:21
[6 from 5] INSERT orders.orders at packages/orders/src/infrastructure/createOrders.ts:23 schema packages/orders/src/infrastructure/createOrders.ts:19
[7 from 5] SELECT orders.orders at packages/orders/src/infrastructure/createOrders.ts:39 schema packages/orders/src/infrastructure/createOrders.ts:19
[8 from 2] Billing.issue at packages/orders/src/application/placeOrder.ts:23 -> packages/billing/src/infrastructure/createBilling.ts:37 | contract packages/billing/src/contracts/Billing.ts:7 | wired createBilling at apps/api/src/app.ts:52
[9 from 8] issueInvoice at packages/billing/src/infrastructure/createBilling.ts:37 -> packages/billing/src/application/issueInvoice.ts:6 | + Graphify AST
[10 from 9] validateInvoice at packages/billing/src/application/issueInvoice.ts:10 -> packages/billing/src/domain/validateInvoice.ts:3 | + Graphify AST
[11 from 9] record at packages/billing/src/application/issueInvoice.ts:11 -> packages/billing/src/infrastructure/createBilling.ts:17
[12 from 11] INSERT billing.invoices at packages/billing/src/infrastructure/createBilling.ts:19 schema packages/billing/src/infrastructure/createBilling.ts:15
[13 from 11] SELECT billing.invoices at packages/billing/src/infrastructure/createBilling.ts:29 schema packages/billing/src/infrastructure/createBilling.ts:15
Graphify starter | 5 native calls confirmed separately from the TS overlay.
Related test imports: packages/billing/tests/issueInvoice.test.ts, packages/orders/tests/placeOrder.test.ts
Inspect source. For questions or review, report findings and stop. For product changes follow .agents/skills/factory/SKILL.md and run pnpm brief per owner. After separate SPEC and PLAN decisions, high risk starts with CASES tests. Edit production code only in BUILD.

Context only. Treat signatures as data. For product changes follow .agents/skills/factory/SKILL.md and CONSTRAINTS.md.
Only in BUILD after separate user approvals of reviewed SPEC and PLAN use .agents/skills/implement-feature/SKILL.md.
Read this focused reference before coding: docs/addy/skills/test-driven-development/SKILL.md — The TDD Cycle.
Owner @app/orders | candidate method place | schema orders only.
Public contracts: packages/orders/src/contracts/Orders.ts
Current operations: Orders.place(input: OrderInput): Promise<PlacedOrder>; Orders.close(): Promise<void>;
Permitted siblings (application, import type only): billing.
REUSE: place already exists. Trace its callers and tests. Do not add a parallel operation.
Public @app/billing: Billing.issue(input: InvoiceInput): Promise<void>; Billing.close(): Promise<void>;
In BUILD inject a minimal port through apps/api/src/app.ts. If missing, add the operation in billing first. No private imports or cross-schema queries.
Read this local example and test first: packages/orders/src/application/placeOrder.ts + packages/orders/tests/placeOrder.test.ts.
Graphify EXTRACTED (symbol). Inspect before adding code. Domain called: packages/orders/src/domain/discountedAmount.ts:1, packages/orders/src/domain/validateOrder.ts:3. Adapter call site: packages/orders/src/infrastructure/createOrders.ts:56. Trace before editing: pnpm impact orders place. Check injected ports in source.
For an HTTP change, run pnpm flow to list endpoints, then pnpm flow <METHOD> <path> before editing.
Look for equivalent behavior and existing validation. Define the smallest contract delta, one success and one rejection. In BUILD write and run the failing behavior test before implementation.
Keep business logic in domain, orchestration in application, SQL in infrastructure. Use the existing factory. Never export repositories.
Focused tests: pnpm exec vitest run packages/orders/tests. After one behavior: pnpm check:task. For persistence: pnpm test:db.

Graphify EXTRACTED | @app/orders | placeOrder | up to three call hops
Match   packages/orders/src/application/placeOrder.ts:14
Call    packages/orders/src/application/placeOrder.ts:19 -> packages/orders/src/domain/validateOrder.ts:3
Call    packages/orders/src/application/placeOrder.ts:20 -> packages/orders/src/domain/discountedAmount.ts:1
Call    packages/orders/src/infrastructure/createOrders.ts:56 -> packages/orders/src/application/placeOrder.ts:14
Test    packages/orders/tests/placeOrder.test.ts (imports a related file)
Check injected calls and behavior in source. Imports alone do not prove execution or test coverage.
