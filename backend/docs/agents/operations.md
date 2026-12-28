# Add an HTTP operation

First settle who owns the decision. A new use of an existing rule usually belongs to the module that has it. Before you introduce a module, justify its responsibility, its transaction boundary and its rights to data. Open the [map](../../ARCHITECTURE.md) and the nearest working operation with `pnpm card POST /orders`, `pnpm brief orders place billing` and `pnpm flow POST /orders --json`.

Before the edit state input, result, side effects and a situation that would expose a wrong implementation. Say whether the operation writes, reads or only computes. If it must not write, check that after a successful response too. A public contract or money means [high risk](high-risk.md). In PLAN name the [test that proves each task](high-risk.md#plan) of a new operation.

## In BUILD

| Place | Change | Mind |
| --- | --- | --- |
| `packages/<owner>/src/contracts/` | The method in the one public service type | The client knows only input and result |
| `operations/<method>/execute.ts` in `src` | A named function. Take a shared rule from your own domain | Pass in only the functions it needs, to a pure computation only data |
| `decision.ts`, `postgres.ts` beside it | Only for a separate decision or a query to your own schema | SQL returns state, the module decides. Import nothing from inside another operation |
| `infrastructure/create*.ts` | Bind the method to operation and ports | An explicit object with arrow functions: `place: (input) => placeOrder(input, save, issue)` |
| `apps/api/src/routes/<owner>/<method>.route.ts` | One `register<Owner><Method>` with one `api.post` or the like, in the shape of the [example](../../apps/api/src/routes/orders/place.route.ts), with schema and error handler | Accept only `Pick<Orders, 'place'>` or the like: no factory, database URL or other method |
| [`tools/routes/public.json`](../../tools/routes/public.json) | The approved method, path, order of public calls, writes and access | Agree it with the reviewer. Never copy the running API into it: it is there to show a renamed address |
| `docs/features/<owner>.<method>.md` | The scenarios as the customer sees them, method and path in one code span | Each ID in the first column (`ORD-01`) starts exactly one literal `t.test` title in the [HTTP tests](../../tools/db/http.test.mjs). Keep the tests approved in CASES |

- **Access.** `pure` with `"writes": []`: the factory only forwards, `(input) => compute(input)`, without SQL port, callback or other service. `read` may read. `write` lists every expected write. Test the effects in the error branch too.
- **Whole numbers.** `config: { exactIntegers: true }` judges JSON numbers as written, as both order routes do.
- **An ID in the path.** Set `routerOptions.maxParamLength`: Fastify refuses a segment over 100 UTF-16 units. An order ID has up to 128 characters and an emoji counts twice, so it needs at least 256. Handle a decoded NUL (`%00`) by the agreed contract before PostgreSQL, otherwise the client gets a 500.
- **Registry.** Run `pnpm routes:generate` and read the diff of `routes.generated.ts`. For the first route of an owner pass the services in [app.ts](../../apps/api/src/app.ts) in the order of the new `registerRoutes` signature.
- **Afterwards** compare the card of the new route with what you planned.

## The way back

Plan it before publishing. For a new route without data changes stop the client's calls and restore app, registry, contract and tests together. Once rows were written, settle separately what happens to them and whether an older reader copes with them.

## What the example promises beyond its cards

- `orderId`: 1 to 128 characters, one of them not blank, no NUL or lone surrogate. `amountCents`: the price before the discount, 1 to 2,147,483,647. `discountPct`: whole, 0 to 50, missing means 0. Extra fields, numbers as text and `null` are refused, the body limit is 16 KiB.
- Errors: 400 `INVALID_ORDER` or `INVALID_QUOTE`, 409 `ORDER_CONFLICT`, 413 `PAYLOAD_TOO_LARGE`, 415 `UNSUPPORTED_MEDIA_TYPE`, 500 `INTERNAL_ERROR`.
- The API trusts its caller. A real shop needs prices from a trusted source and a check on the server of who may get a discount.
