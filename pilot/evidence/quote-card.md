# Pokaż należność przed zakupem

Zaufany klient API wysyła `POST /orders/quote` z ceną w centach i opcjonalnym całkowitym procentem rabatu od 0 do 50. Podgląd wyłącznie oblicza kwotę. Nie rezerwuje ceny. Przy zakupie wyślij pierwotną cenę i procent oraz własne orderId. Przekazanie należności jako ceny początkowej spowodowałoby ponowne naliczenie rabatu.

| ID | Zachowanie klienta i wynik |
| --- | --- |
| QTE-01 | Wyślij dwukrotnie równolegle 101 centów z rabatem 50%. Obie odpowiedzi to 200 z samym `{"amountCents":51}`. Żadnego zamówienia ani faktury. Dopiero osobny zakup tworzy po jednym rekordzie na 51. |
| QTE-02 | Dla 102 i 49% oczekuj 52, dla 45 i 30% oczekuj 32. Przy 25% cena 2 daje 2, a 6 daje 5. Sprawdź również 1, 2147483647 oraz pominięty i zerowy rabat. Poprawne są również całkowite wartości zapisane jako 4.50e1 i 100e-2. |
| QTE-03 | Dodatkowe pole, również orderId, ułamek, złe typy, przekroczone zakresy, pusty lub uszkodzony JSON zwracają 400 INVALID_QUOTE. Podgląd sprawdza oryginalny zapis liczb w JSON, więc odrzuca nawet 2147483647.0000001 i rabat 1e-500. Obowiązują też 413 i 415. Brak zmian danych. |
| QTE-04 | Przy niedostępnych połączeniach z bazą ta sama wycena w działającym API nadal zwraca 200 i 51. |

Sprawdź pełną odpowiedź i stan danych w izolowanej bazie przez `pnpm test:http`. Podgląd nie pobiera połączenia z żadnej puli.

## Punkty zmiany

Możliwe ścieżki z TypeScript. Potwierdź wykonanie przez pnpm test:http.

- POST /orders/quote | apps/api/src/routes/orders/quote.route.ts:28 | docs/features/orders.quote.md
- orders.quote | dostęp operacji według tools/routes/public.json — pure
- Orders.quote | packages/orders/src/contracts/Orders.ts:18 | createOrders @ apps/api/src/app.ts:40 | schemat orders | dozwolone zależności modułu billing
- quoteOrder | packages/orders/src/operations/quote/execute.ts:5
- validatePrice | packages/orders/src/domain/validatePrice.ts:3
- discountedAmount | packages/orders/src/domain/discountedAmount.ts:10
- verifyPayable | packages/orders/src/domain/discountedAmount.ts:4

Lokalizacje testów. Wynik wymaga osobnego uruchomienia.

- tools/db/http.test.mjs:313 | QTE-01 previews the same price without writes
- tools/db/http.test.mjs:325 | QTE-02 rounds once and accepts both price limits and optional zero
- tools/db/http.test.mjs:341 | QTE-03 rejects malformed previews and never acquires a connection
- tools/db/http.test.mjs:362 | QTE-04 previews even when neither database is reachable

Graphify starter | potwierdzone miejsca wywołań AST 4.
