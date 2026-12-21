# Jedna operacja bez zapisu

Wybór Orders.quote zamiast flagi w place eliminuje przekazywanie portów zapisu do kodu wyceny. Użyjemy istniejącej polityki liczb i wspólnego schematu pricing. Fastify odpowiada za kształt i typy JSON. Publiczna metoda Orders sprawdza poprawność liczb niezależnie od transportu.

| AC | Dane | Wynik | Skutki |
| --- | --- | --- | --- |
| AC1 | 101 i 50%, 2 i 25%, 6 i 25%, 1 i 50%, int4 max i 50% | 200 z jedynym polem amountCents równym 51, 2, 5, 1, 1073741824 | Brak |
| AC1 | 102 i 49% | 200 z dokładnie {"amountCents":52}, choć zaokrąglenie zawsze w górę dałoby 53 | Brak |
| AC1 | 99 bez rabatu oraz z 0% | Oba 99 | Brak |
| AC2 | Brak ceny, cena 0 lub 2147483648, ułamek, null, ciąg, ujemny rabat lub 51%, orderId, zepsuty lub pusty JSON | 400 INVALID_QUOTE | Brak |
| AC2 | XML oraz za duże JSON | 415 UNSUPPORTED_MEDIA_TYPE lub odpowiednio 413 PAYLOAD_TOO_LARGE | Brak |
| AC3 | Wielokrotne 101 i 50%, równolegle, również bez dostępnej bazy | 200 z 51 | Bez użycia puli, bez zapisu w obu tabelach |
| AC4 | Bezpośrednie quote z kwotą 0 albo 2147483648 bez rabatu lub ceną 100 i rabatem 51% | Odrzucenie RangeError dla każdego wejścia | Bez wywołania Billing i bez zapisu |
| AC4 | Podgląd, potem zakup za 101 z rabatem 50% | Obie odpowiedzi mają należność 51 | Dopiero zakup tworzy po jednym rekordzie na 51 |

## T1 AC1 AC2 AC3 AC4 Wyliczenie i weryfikacja od kontraktu do klienta

Proof T1 http | QTE-01 previews the same price without writes

Jeden niewielki przypadek użycia ma jeden pionowy etap. Najpierw w CASES przygotować testy klienta na istniejącym serwerze i tymczasowym Postgresie w tools/db/http.test.mjs. Sprawdzać pełne odpowiedzi, niezależne migawki obu tabel i dziennik INSERT po wycenach oraz po odrzuceniach. Odnotować pobrania połączeń, osobno przetestować API przy niedostępnych połączeniach. W packages/orders/tests/quote.test.ts wywołać publiczne Orders ze szpiegiem Billing oraz podmienioną wartością wzoru domeny. Przed zmianą potwierdzić asercją brak metody i 404 na trasie, zachowując udane testy starego API. Zlecić niezależne review CASES.

W BUILD dodać w Orders typy oraz metodę quote, nazwaną funkcję operacji w operations/quote/execute.ts i przekazanie samego wejścia w createOrders. Ponownie użyć validatePrice i discountedAmount. Bez adaptera DB, bez Billing i nowego wzoru. Najpierw sprawdzić publiczne API modułu. Następnie w apps/api/src/routes/orders/quote.route.ts wprowadzić schemat, lokalne błędy oraz projekcję samego quote. Dodać zatwierdzony wpis pure w tools/routes/public.json, wygenerować rejestr oraz uzupełnić mapę klienta i nawigację. Odświeżyć Graphify. Sprawdzić kartę, ślad bez SQL i rejestrację, zapisać dokładny GREEN i uruchomić pełne prove. W odrębnej kopii sprawdzić, czy poprawna odpowiedź z dodatkowym zapisem oblewa test.

Wdrożenie przez standardową wymianę wersji API. Dopiero potem włączyć klienta. Brak zmian ról i migracji. Wycofać klienta i przywrócić poprzedni artefakt z poprzednim rejestrem. Stary zakup nadal ma działać. Ryzyka to pomylenie ceny bazowej z końcową i założenie gwarancji między wersjami.
