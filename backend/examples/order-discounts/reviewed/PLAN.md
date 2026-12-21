# Rabat i tożsamość zamówienia

Orders odpowiada za obliczenie należności. Billing dostaje jej ostateczną wartość. Identyfikator zamówienia wiąże klienta z pierwotną parą kwoty i procentu.

| Kryterium | Wejście lub stan początkowy | Wynik HTTP | Stan po wywołaniu |
| --- | --- | --- | --- |
| AC1 | Procent spoza 0–50, ułamek, tekst, null lub wartość logiczna | 400 INVALID_ORDER | Brak obu zapisów |
| AC1 AC3 | Brak rabatu, następnie jawne 0% | Dwa razy 200 | Jedno zamówienie i jedna faktura |
| AC2 | 101 lub 1 cent przy 50% | 200 z kwotą 51 lub 1 | Ta sama należność w obu tabelach |
| AC2 | 102 centy przy 49% | 200 z kwotą 52 | Obie tabele zawierają 52 |
| AC2 | 2 147 483 647 centów przy 50% | 200 z kwotą 1 073 741 824 | Bez przepełnienia w bazie |
| AC3 | Wiersz sprzed migracji, 35 centów, ponowienie z 0% | 200 | Zachowane 35 centów i 0%, bez nowego zapisu |
| AC3 | Dwa równoczesne żądania 101/50%, potem 102/50% pod tym samym ID | Dwa razy 200, potem 409 | Po jednym zapisie na 51 centów |
| AC3 | 1/50%, następnie 1/49% pod tym samym ID | 200, potem 409 | Po jednym zapisie na 1 cent |
| AC4 | Odmowa zapisu Orders dla 100/10% | 500 | Brak obu zapisów |
| AC4 | Odmowa wystawienia faktury dla 100/10% | 500 | Zamówienie na 90, bez faktury |
| AC4 | Po awarii faktury ponowienie 90/0% | 409 ORDER_CONFLICT | Wciąż bez faktury |
| AC4 | Następnie oryginalne 100/10% | 200 | Jedna faktura na 90 |

Po akceptacji planu do indeksu trafią wyłącznie testy w `packages/orders/tests/placeOrder.test.ts` i `tools/db/http.test.mjs`. Przed pierwszą zmianą kodu wymagane są RED i recenzja CASES. Po niej oba pliki pozostaną niezmienione.

## T1 AC1 AC2 Wyliczenie i przekazanie kwoty do Billing

Rozszerzyć kontrakt Orders o opcjonalny `discountPct`. W `placeOrder` znormalizować brak procentu do zera, sprawdzić dane także bez Fastify i raz zaokrąglić należność z połówkami w górę. Przekazać do zapisu cenę wyjściową, procent i kwotę końcową. Do Billing oraz do wyniku operacji przekazać kwotę końcową. Porty zapisu i fakturowania zastępują w tej próbie funkcje kontrolne Vitest.

Sprawdzić test `charges 101 cents at 50 percent off as 51 cents` z zestawu `unit`. Samo T1 nie otwiera nowego pola w HTTP.

## T2 AC1 AC2 AC3 AC4 Przyjęcie rabatu przez HTTP i bezpieczne ponowienie

Dopuścić opcjonalny procent w Fastify bez konwersji typów. Odpowiedź zachowuje pola `orderId`, `amountCents` i `status`. Migracja 002 pod rolą `orders_owner` zapisze w starszych wierszach dotychczasową kwotę i 0%. Dodać migrację do `db/compose-init.sql`. Przy kolizji ID adapter porówna oba wejścia i wynik przed Billing. Bez zmian w API Billing i uprawnieniach.

Sprawdzić test `discount retries require the original inputs after a failed invoice` z zestawu `http`. Zbadać stan obu tabel i kolejność zapisów po każdym kroku. Włączyć scenariusze zaokrągleń, migracji i współbieżności do końcowej weryfikacji. Dostosować próby celowych błędów do zmienionej sygnatury zapisu.

Na wdrożenie przewidzieć przerwę w zapisie, kopię danych i wymianę procesu API razem z migracją. Powrót do starego zapisu wymaga zatrzymania ruchu i odtworzenia zgodnych danych. Zachować informacje o rabatach.
