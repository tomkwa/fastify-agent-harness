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

W Orders użyj już obliczonej należności. Zmień typ odpowiedzi podglądu, wynik operacji i serializację HTTP. Utrzymaj osobny kontrakt zakupu. Uaktualnij kartę operacji i testy ścisłego kształtu JSON, w tym test właściciela ceny w BUILD. Dodaj próbę QTE-05 po zdefiniowaniu funkcji preview i state w tools/db/http.test.mjs. Sprawdź również dotychczasowe scenariusze zakupu i błędnego podglądu.

Przed wdrożeniem sprawdź, czy klienci akceptują dodatkowe pole. Najpierw wydaj zgodnego klienta, jeśli odrzuca nową odpowiedź. Brak migracji. Wycofanie zmiany wymaga zachowania zgodności klienta z odpowiedzią bez savedCents.
