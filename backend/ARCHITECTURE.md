# System map

One Node.js process with Fastify, two modules and two PostgreSQL logins. Each module has its own schema, migrations and connection pool. The client repeats a request after a failure. There is no worker.

## Before you change code

| Task | Open | Check |
| --- | --- | --- |
| Discount, rounding or amount | [The price rule in Orders](packages/orders/src/domain/discountedAmount.ts) and [price validation](packages/orders/src/domain/validatePrice.ts) | `pnpm test` and the real amounts in both tables |
| Allowed range of amounts | [HTTP schema](apps/api/src/pricing.ts), the `domain` of both modules and the SQL constraints | Boundary tests in `packages/*/tests` |
| Price preview | [Quote](packages/orders/src/operations/quote/execute.ts) and [route](apps/api/src/routes/orders/quote.route.ts) | `pnpm card POST /orders/quote` and [no effects](docs/features/orders.quote.md). No write ports, database or Billing |
| Placing or repeating an order | [Flow](packages/orders/src/operations/place/execute.ts), [comparison of the data](packages/orders/src/operations/place/decision.ts), [SQL](packages/orders/src/operations/place/postgres.ts) | `pnpm card POST /orders` and [customer scenarios](docs/features/orders.place.md) |
| Issuing an invoice | [Billing.issue](packages/billing/src/operations/issue/execute.ts) and [SQL](packages/billing/src/operations/issue/postgres.ts) | A matching repeat and a conflicting amount, `pnpm test:http` |
| HTTP | [Order route](apps/api/src/routes/orders/place.route.ts), [composition](apps/api/src/app.ts) and [approved contract](tools/routes/public.json) | `pnpm check:routes`, `pnpm check:flow` and `pnpm check:cards` |
| Import or table | [Allowed dependencies](tools/architecture/modules.json) and [rights](docs/agents/database.md) | `pnpm check:architecture` and `pnpm test:db` |

## Three decisions

1. **Orders sets the amount due.** The incoming `amountCents` is the price before the discount, the outgoing one the amount due. The private type `Payable` keeps them apart inside Orders. Check the mapping to Billing too with 101 cents and 50%: 51 in both tables.
2. **Billing owns the invoice.** It gets the order ID and the computed amount and knows neither price nor percent. Orders uses the public port `Billing.issue`. The reverse dependency and access to the other's table are forbidden.
3. **Order and invoice are saved in separate transactions.** After a failed invoice the order may stay in the database. Repeating the same data completes the purchase once the cause is gone. Other data under the same ID are a conflict, even with the same amount due. If the product needs completion without the client, reopen this decision.

[Add an operation](docs/agents/operations.md) · [Database and migrations](docs/agents/database.md) · [High risk](docs/agents/high-risk.md) · [Import rules and error codes](docs/agents/architecture.md) · [Flow and graph](docs/agents/flow.md) · [What verification proves](docs/agents/verification.md)

Work in `.features/` and replays in `examples/` may describe earlier versions. Confirm today's behavior in source and tests.
