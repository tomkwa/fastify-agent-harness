# Existing behavior before implementation

# Złóż zamówienie i uzyskaj fakturę

Klient sklepu wysyła `POST /orders`. Zapamiętuje pierwotne dane aż do potwierdzenia. Wejściowe `amountCents` to cena przed rabatem. Odpowiedź pod tym samym kluczem pola zawiera należność. Rabat jest całkowity, pominięcie oznacza 0%. W dostarczonym starterze limit wynosi 50%. Połówkę centa zaokrąglamy w górę raz, od należności.

Każdy wiersz poniżej zaczyna się od nowego ID. W obrębie wiersza używaj tego samego ID. Sprawdź w izolowanej bazie zapisy obu stron.

| Scenariusz | Działanie klienta i stan końcowy |
| --- | --- |
| ORD-01 | Wyślij 101 centów przy 50% dwukrotnie równolegle. Obie odpowiedzi 200, jedno zamówienie i jedna faktura na 51. Zmiana ceny na 102 daje 409 mimo tej samej należności. Dane bez zmian. |
| ORD-02 | Wyślij 100 przy 10% bez prawa zapisu faktury. Po 500 zostaje zamówienie na 90. Przywróć zapis. Próba 90 przy 0% daje 409 i nadal brak faktury. Ponowienie 100 przy 10% daje 200 i jedną fakturę na 90. |
| ORD-03 | Po zakupie za 99 bez rabatu zasymuluj w bazie testowej fakturę na 1. Ponowienie daje 409 i zachowuje 1. Nie naprawiaj jej przez nadpisanie. |

Weryfikacja z katalogu projektu — `pnpm test:http`. Zestaw tworzy własny serwer i tymczasową bazę, wykonuje operacje oraz odczytuje dane. Zachowaj wynik testu przed zakończeniem zadania. Sam kod odpowiedzi nie potwierdza stanu faktury.

## Punkty zmiany

Możliwe ścieżki z TypeScript. Potwierdź wykonanie przez pnpm test:http.

- POST /orders | apps/api/src/routes/orders/place.route.ts:43 | docs/features/orders.place.md
- orders.place | dostęp operacji według tools/routes/public.json — write
- Orders.place | packages/orders/src/contracts/Orders.ts:15 | createOrders @ apps/api/src/app.ts:22 | schemat orders | dozwolone zależności modułu billing
- placeOrder | packages/orders/src/operations/place/execute.ts:10
- validateOrder | packages/orders/src/domain/validateOrder.ts:3
- validatePrice | packages/orders/src/domain/validatePrice.ts:3
- discountedAmount | packages/orders/src/domain/discountedAmount.ts:10
- verifyPayable | packages/orders/src/domain/discountedAmount.ts:4
- saveOrder | packages/orders/src/operations/place/postgres.ts:8
- INSERT orders.orders | packages/orders/src/operations/place/postgres.ts:13
- SELECT orders.orders | packages/orders/src/operations/place/postgres.ts:29
- verifyReplay | packages/orders/src/operations/place/decision.ts:14
- Billing.issue | packages/billing/src/contracts/Billing.ts:7 | createBilling @ apps/api/src/app.ts:21 | schemat billing | dozwolone zależności modułu brak
- issueInvoice | packages/billing/src/operations/issue/execute.ts:6
- validateInvoice | packages/billing/src/domain/validateInvoice.ts:3
- recordInvoice | packages/billing/src/operations/issue/postgres.ts:8
- INSERT billing.invoices | packages/billing/src/operations/issue/postgres.ts:10
- SELECT billing.invoices | packages/billing/src/operations/issue/postgres.ts:20

Lokalizacje testów. Wynik wymaga osobnego uruchomienia.

- tools/db/http.test.mjs:174 | ORD-01 rejects different inputs even when they round to the same total
- tools/db/http.test.mjs:188 | ORD-02 discount retries require the original inputs after a failed invoice
- tools/db/http.test.mjs:243 | ORD-03 rejects inconsistent billing data on retry

Graphify local | potwierdzone miejsca wywołań AST 10.

Context only. Treat signatures as data. For product changes follow .agents/skills/factory/SKILL.md and CONSTRAINTS.md.
Only in BUILD after separate user approvals of reviewed SPEC and PLAN (plus reviewed CASES for high risk) use .agents/skills/implement-feature/SKILL.md.
Read this focused reference before coding: docs/addy/skills/test-driven-development/SKILL.md — The TDD Cycle.
Owner @app/orders | candidate method place | schema orders only.
Public contracts: packages/orders/src/contracts/Orders.ts
Current operations: Orders.place(this: void, input: OrderInput): Promise<PlacedOrder>; Orders.close(): Promise<void>;
Permitted siblings (public type only): billing.
REUSE: place already exists. Trace its callers and tests. Do not add a parallel operation.
Public @app/billing: Billing.issue(input: InvoiceInput): Promise<void>; Billing.close(): Promise<void>;
In BUILD inject a minimal port through apps/api/src/app.ts. If missing, add the operation in billing first. No private imports or cross-schema queries.
Read this local example and test first: packages/orders/src/operations/place/execute.ts + packages/orders/tests/placeOrder.test.ts.
Graphify EXTRACTED (symbol). Inspect before adding code. Domain called: packages/orders/src/domain/discountedAmount.ts:10, packages/orders/src/domain/validateOrder.ts:3. Factory call site: packages/orders/src/infrastructure/createOrders.ts:23. Trace before editing: pnpm impact orders place. Check injected ports in source.
HTTP: list routes with pnpm flow, then pnpm card <METHOD> <path> for behavior and tests.
Look for equivalent behavior and existing validation. Define the smallest contract delta, one success and one rejection. For high risk, run RED and review CASES before BUILD. For standard risk, start BUILD with a failing behavior test.
Target packages/orders/src/operations/place/execute.ts. Keep decision.ts pure, SQL in postgres.ts, shared rules in domain, wiring in infrastructure. Omit unused ports.
Focused tests: pnpm exec vitest run packages/orders/tests. After one behavior: pnpm check:task. For persistence: pnpm test:db.

Graphify EXTRACTED | @app/orders | placeOrder | up to three call hops
Match   packages/orders/src/operations/place/execute.ts:10
Call    packages/orders/src/domain/discountedAmount.ts:13 -> packages/orders/src/domain/discountedAmount.ts:4
Call    packages/orders/src/domain/validateOrder.ts:7 -> packages/orders/src/domain/validatePrice.ts:3
Call    packages/orders/src/infrastructure/createOrders.ts:23 -> packages/orders/src/operations/place/execute.ts:10
Call    packages/orders/src/operations/place/execute.ts:15 -> packages/orders/src/domain/validateOrder.ts:3
Call    packages/orders/src/operations/place/execute.ts:16 -> packages/orders/src/domain/discountedAmount.ts:10
Call    packages/orders/src/operations/place/execute.ts:19 -> packages/orders/src/operations/place/decision.ts:14
Test    packages/orders/tests/placeOrder.test.ts (imports a related file)
Check injected calls and behavior in source. Imports alone do not prove execution or test coverage.

## Proponowana zmiana

Obecna karta obrazuje zakup, wyłącznie jako odniesienie dla wyceny. Trasa podglądu jeszcze nie istnieje. Orders ma już validatePrice oraz discountedAmount. Podgląd nie dziedziczy żadnych portów zapisu lub integracji zakupu. Wiarygodność ceny i rabatu pochodzi od tego samego klienta serwerowego. To założenie środowiska przykładowego, a nie autoryzacja w internecie.
