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
- Orders.place | packages/orders/src/contracts/Orders.ts:19 | createOrders @ apps/api/src/app.ts:40 | schemat orders | dozwolone zależności modułu billing
- placeOrder | packages/orders/src/operations/place/execute.ts:10
- validateOrder | packages/orders/src/domain/validateOrder.ts:3
- validatePrice | packages/orders/src/domain/validatePrice.ts:3
- discountedAmount | packages/orders/src/domain/discountedAmount.ts:10
- verifyPayable | packages/orders/src/domain/discountedAmount.ts:4
- saveOrder | packages/orders/src/operations/place/postgres.ts:8
- INSERT orders.orders | packages/orders/src/operations/place/postgres.ts:13
- SELECT orders.orders | packages/orders/src/operations/place/postgres.ts:29
- verifyReplay | packages/orders/src/operations/place/decision.ts:14
- Billing.issue | packages/billing/src/contracts/Billing.ts:7 | createBilling @ apps/api/src/app.ts:39 | schemat billing | dozwolone zależności modułu brak
- issueInvoice | packages/billing/src/operations/issue/execute.ts:6
- validateInvoice | packages/billing/src/domain/validateInvoice.ts:3
- recordInvoice | packages/billing/src/operations/issue/postgres.ts:8
- INSERT billing.invoices | packages/billing/src/operations/issue/postgres.ts:10
- SELECT billing.invoices | packages/billing/src/operations/issue/postgres.ts:20

Lokalizacje testów. Wynik wymaga osobnego uruchomienia.

- tools/db/http.test.mjs:174 | ORD-01 rejects different inputs even when they round to the same total
- tools/db/http.test.mjs:188 | ORD-02 discount retries require the original inputs after a failed invoice
- tools/db/http.test.mjs:243 | ORD-03 rejects inconsistent billing data on retry

Graphify starter | potwierdzone miejsca wywołań AST 10.
