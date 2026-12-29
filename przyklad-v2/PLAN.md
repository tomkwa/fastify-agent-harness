# Kwota zaoszczędzona przy podglądzie

| AC | Wejście | Oczekiwanie | Skutki |
| --- | --- | --- | --- |
| AC1 | 101 centów, 50% | 200, amountCents=51, savedCents=50 | Bez zapisów |
| AC2 | 100 centów, brak rabatu | 200, amountCents=100, savedCents=0 | Bez zapisów |
| AC2 | 1 cent, 50% | 200, amountCents=1, savedCents=0 | Bez zapisów |
| AC3 | Podgląd poprawny i niepoprawny | Zachowanie istniejących błędów | Stan obu tabel oraz rejestr zapisów pozostają takie same |
| AC3 | Zakup 101 centów, 50% | Dotychczasowy kontrakt zakupu | Po jednym zamówieniu i fakturze |

## T1 AC1 AC2 AC3 Dodaj savedCents w odpowiedzi podglądu

Proof T1 http | QTE-05 returns savedCents after rounding without writes

Po zgodzie użytkownika na [SPEC](SPEC.md) i recenzji planu rozpocznij [CASES](https://github.com/tomkwa/fastify-agent-harness/blob/f3eaff46f2db111cc41aa86d65aa8750fe1b22c5/backend/docs/agents/high-risk.md#cases). Dodaj [próbę QTE-05](QTE-05.txt) po definicjach `preview` i `state` w [testach HTTP](../backend/tools/db/http.test.mjs). Zaktualizuj tam i w [testach Orders](../backend/packages/orders/tests/quote.test.ts) ścisłe oczekiwania dla poprawnego podglądu. Przy podstawionej należności 47 z ceny 101 oczekuj oszczędności 54. Sprawdź RED i zleć recenzję testów.

W BUILD użyj w Orders już obliczonej należności. Zmień typ odpowiedzi podglądu, wynik operacji i serializację HTTP. Utrzymaj osobny kontrakt zakupu. Uaktualnij kartę operacji i [test właściciela ceny](../backend/tools/db/price-owner.test.mjs), który leży poza zakresem CASES. Zachowaj ocenione testy bez zmian. Sprawdź również dotychczasowe scenariusze zakupu i błędnego podglądu.

Przed wdrożeniem sprawdź, czy klienci akceptują dodatkowe pole. Najpierw wydaj zgodnego klienta, jeśli odrzuca nową odpowiedź. Brak migracji. Wycofanie zmiany wymaga zachowania zgodności klienta z odpowiedzią bez savedCents.
