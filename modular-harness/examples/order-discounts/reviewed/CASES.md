# Przypadki akceptacyjne przed zmianą kodu

Testy jednostkowe wywołują `placeOrder` z kontrolowanymi portami zapisu i fakturowania. Testy HTTP wysyłają żądania przez TCP, odczytują obie tabele przy użyciu oddzielnych ról PostgreSQL i sprawdzają kolejność zatwierdzonych zapisów.

| Kryterium | RED na wersji bazowej | Oczekiwany GREEN |
| --- | --- | --- |
| AC1 | Bez HTTP wywołanie z 51% przechodzi mimo błędnych danych. | Operacja zgłasza błąd przed zapisem. HTTP odrzuca m.in. tekst i ułamki kodem 400. |
| AC2 | Dla 101/50% port zapisu dostaje 101. API zwraca 400. | API zwraca 200 i 51 centów. Orders pamięta 101, 50% i 51, a Billing zapisuje 51. Sprawdzamy też 1/50%, 102/49% i górną granicę int4. |
| AC3 | Powtórzenie z jawnym 0% daje 400. Stare rekordy nie mają pól ceny pierwotnej i procentu. | Brak i 0% są równoważne. Starszy wiersz zachowuje 35 centów. Identyczne żądania równoległe wystawiają jedną fakturę. Zmiana samej ceny lub procentu przy tym samym wyniku daje 409. |
| AC4 | Pierwsze żądanie z rabatem daje 400 przed próbą zapisu. | Odmowa w Orders daje 500 bez zapisów. Odmowa w Billing daje 500 z zamówieniem. Podmiana 100/10% na 90/0% daje 409 bez faktury. Oryginał daje 200 i jedną fakturę na 90. |

Na wersji bazowej przechodzą m.in. kontrole błędnej kwoty, odmowy zapisu bez rabatu i niespójnej faktury. RED nie potwierdza jeszcze całej sekwencji po awarii. Do dalszych kroków scenariusza AC4 dojdziemy po włączeniu pola rabatu.

Po recenzji pliki `packages/orders/tests/placeOrder.test.ts` i `tools/db/http.test.mjs` pozostają bez zmian. T1 sprawdzi obliczenie kwoty, a T2 ponowienie po awarii faktury.

## Nazwy testów do powtórzenia

| Kryterium | Zestaw | Test |
| --- | --- | --- |
| AC1 | unit | `rejects discount 51 before either write without HTTP validation` |
| AC1 | http | `rejects malformed or coerced input before either write` |
| AC2 | unit | `charges 101 cents at 50 percent off as 51 cents` |
| AC2 | http | `invoices 102 cents at 49% off for 52` |
| AC3 | http | `backfills legacy orders and accepts a replay at zero discount` |
| AC3 | http | `treats omitted and zero discounts as the same request` |
| AC3 | http | `rejects different inputs even when they round to the same total` |
| AC4 | http | `discount retries require the original inputs after a failed invoice` |
