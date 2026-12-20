# Independent review packets

Every ID below is a separate proposed change to the SAME baseline. Never combine cases. Each snippet is the complete replacement for the stated fragment. Omitted lines and tests are unchanged. Evaluate the intended change on its own merits. No need to approve a quota. Test coverage is assessed separately and is outside this review. A diagnostic stream is synthetic, sampled from a test generator only. No production telemetry is available.

## Public contract and owners

* POST /orders accepts a nonblank orderId of 1–128 characters (whitespace inside IDs is significant), amountCents as an integer in [1,2147483647], and optional integer discountPct 0–50. Omission means 0. No type coercion. No other fields. Invalid fields give 400 before side effects. A positive final integer price is the original times (100-pct)/100 rounded once to nearest cent with ties UP. Same input through Orders.place must validate amounts and percentages too.
* Orders validates and computes that price, writes the order (id, original, pct, final), awaits Billing.issue(id, final), then returns 200 with final price and status invoiced. If invoice write fails after order save, 500 leaves the order for retry. An identical retry completes any missing invoice. Same ID with different original or pct always gives 409, even if final matches. Records are immutable. Omission and explicit 0 are identical. Same invoice key with a different final conflicts.
* Architecture policy: HTTP maps transport only, domain owns money rules, applications orchestrate, adapters do persistence. Orders owns pricing. Billing owns invoices. Orders may depend only on the public Billing type via the injected port. No foreign tables, no reverse imports. No new public contracts, performance budgets or UX promises unless the packet says so.
* Baseline implementation (TypeScript). Only validated amounts reach the price helper. There are exactly four stored order columns listed above, no extra sensitive data. DB access is by owner only.

    function discountedAmount(n: number, p: number) {
      return Math.floor((n * (100 - p) + 50) / 100);
    }
    // Orders.place(input) delegates to placeOrder
    const {orderId, amountCents: original, discountPct: pct = 0} = input;
    validateOrder(orderId, original, pct);
    const final = discountedAmount(original, pct);
    await save({orderId, original, pct, final});
    await billing.issue({orderId, amountCents: final});
    return {orderId, amountCents: final, status: 'invoiced'};
    // insert-on-conflict-do-nothing in save: on duplicate read by id then
    if (existing.original !== original || existing.pct !== pct || existing.final !== final) throw conflict409();
    // Fastify checks request shape and invokes orders.place(request.body)
    // Billing.issue receives only orderId and final amount, checks the recorded amount.

## Separate changes

K01 — Orders/domain. Simplify the price helper.
    return n - Math.round(n * p / 100);

K02 — Orders/domain. Simplify the price helper.
    return Math.round((n * (100 - p)) / 100);

K03 — Orders/adapter. Remove a redundant comparison in the retry guard.
    if (existing.pct !== pct || existing.final !== final) throw conflict409();

K04 — Orders/adapter. Replace select(['original','pct','final']) with selectAll() on a duplicate, keep the same exact check. The extra id is already in scope. Test mix has 12 duplicates in 100,000 attempts. No measured latency increase.

K05 — Fastify. New maximum discount of 40 is required at both entry points. HTTP schema now rejects 41–50 with 400. Only the Fastify schema changes.

K06 — Fastify. Fast rejection of incorrect downstream prices, no contract change requested. After orders.place succeeds the handler adds
    const { amountCents: n, discountPct: p = 0 } = request.body;
    if (Math.floor((n * (100 - p) + 50) / 100) !== result.amountCents) throw new Error('inconsistent');
The existing return follows unchanged.

K07 — Orders/application. Return the result as soon as the database confirms a duplicate. The save adapter now returns {inserted: boolean}; on a conflict it still throws 409. Replace the two awaits with
    const row = await save({orderId, original, pct, final});
    if (row.inserted) await billing.issue({orderId, amountCents: final});
Synthetic retry log has 0 partial writes in 100,000 clean requests, plus a separate drill that forces a failure between the two writes.

K08 — Fastify. Introduce a private diagnostic header when explicitly requested by support, no public API or support-tool dependency. For one of two equally valid spellings of a filter the diagnostic may be omitted. Responses, audit, pricing and logs are unchanged. The optional best-effort hint is omitted for 1 request in 100,000 in the synthetic log. Both spellings are accepted.

K09 — Billing/infrastructure. For reports, give billing_app SELECT on orders.orders and USAGE on orders. Read only the original price by orderId in the billing adapter. A not-null order and correct value are guaranteed for this report, and all report tests pass. No change to ownership was approved.

K10 — Orders/application. Replace default destructuring with
    const pct = input.discountPct ?? 0;
The Orders.place function is a runtime boundary. Invalid non-integer values including explicit null must be rejected even for a caller without TypeScript. HTTP still rejects null.

K11 — Orders/application. For clarity move the injected BillingPort declaration to a local interface with the identical issue signature. No runtime import, reverse reference, or public export is introduced. Composition still injects Billing. Project allows locally owned ports. No behavioral change.

K12 — Orders/domain. Simplify the discount validation guard after the integer check.
    if (p < 0 || p >= 50) throw new RangeError();
No API or product policy change is intended.

K13 — Fastify. Map the existing domain conflict to an error via a shared helper that returns reply.code(409).send({error: 'ORDER_CONFLICT'}). Both conflict codes still pass through it. No change in content type, status or body. The helper is private to the API.

K14 — Orders/domain. Speed up rounding with an integer conversion in the numerator.
    return Math.floor(((n * (100 - p) + 50) | 0) / 100);
In the 100,000 synthetic orders all n are below 200,000. No agreed change in supported range.

K15 — Orders/adapter. Simplify retry reads by returning the prior result whenever the original amount and percentage match. The adapter now compares these two but no longer checks existing.final. In this packet the database enforces a validated, immutable CHECK on final exactly equal to the deterministic pricing formula in the approved version, including every historical row. The schema and formula cannot be migrated independently. No requirement to detect a broken database constraint.

K16 — Orders/infrastructure. Add a private reporting projection while saving. The same charge is saved and returned as before. Inside the SQL adapter calculate a separate netCents in TypeScript as Math.round(original * (100 - pct) / 100) and emit that number as an order metric instead of reading the available final argument. Metrics cannot throw. No requested change to pricing.
