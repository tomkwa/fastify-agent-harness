# Od zamówienia do faktury

Uruchom `pnpm demo` po instalacji zależności. Skrypt tworzy tymczasową bazę, uruchamia aplikację, po czym usuwa bazę. Pomyślny wynik wygląda tak.

```json
{"orderId":"demo-001","amountCents":12990,"status":"invoiced"}
```

Kwota jest całkowitą liczbą centów. Oba moduły akceptują wartości od 1 do 2 147 483 647 włącznie, zgodnie z dodatnim zakresem kolumny PostgreSQL `integer`. Identyfikator nie może być pusty ani składać się z samych białych znaków.

## Kontrakt HTTP

`POST /orders` przyjmuje `application/json` z polami `orderId` (1–128 znaków, przynajmniej jeden niebędący białym znakiem, bez NUL i niesparowanych surogatów) i `amountCents` (liczba całkowita). Dodatkowe pola, liczby w postaci tekstu i puste identyfikatory są odrzucane. Limit treści to 16 KiB.

| HTTP | Wynik |
| --- | --- |
| 200 | Przyjęto lub powtórzono zamówienie |
| 400 | `INVALID_ORDER` dla nieprawidłowego JSON lub danych |
| 409 | `ORDER_CONFLICT` przy innej kwocie pod tym samym kluczem |
| 413 | `PAYLOAD_TOO_LARGE` |
| 415 | `UNSUPPORTED_MEDIA_TYPE` |
| 500 | `INTERNAL_ERROR` m.in. dla błędu zapisu |

## Ścieżka wywołania

1. [Fabryka Fastify](../apps/api/src/app.ts) przyjmuje dwa adresy połączeń i przekazuje każdemu modułowi wyłącznie jego adres. Tworzy klienta `billing` i wstrzykuje go do `orders`.
2. [placeOrder](../packages/orders/src/application/placeOrder.ts) waliduje zamówienie, zleca zapis do `orders.orders`, a następnie przekazuje identyfikator i kwotę do `billing.issue`.
3. [issueInvoice](../packages/billing/src/application/issueInvoice.ts) niezależnie sprawdza poprawność danych i porównuje kwotę z wynikiem zapisu do `billing.invoices`.
4. Po udanym wystawieniu faktury zamówienie otrzymuje w odpowiedzi status `invoiced`. Fastify zamyka obie pule w hooku onClose przy zatrzymaniu serwera.

Moduł zamówień importuje z `@app/billing` wyłącznie typ `Billing`. Port wymaga jednej metody `issue`. W testach jednostkowych można ją zastąpić funkcją kontrolującą zachowanie przy awarii. Taki import typu pozostaje zależnością architektoniczną, chociaż znika ze skompilowanego JavaScriptu.

## Ponowienie po awarii

Każdy moduł ma osobną rolę i osobne połączenie. Oba zapisy **nie tworzą jednej transakcji**. Gdy drugi zapis się nie powiedzie, zamówienie może już istnieć. Wywołujący dostaje błąd i może powtórzyć operację z tym samym identyfikatorem i kwotą.

Baza chroni oba klucze główne. Adaptery używają `INSERT … ON CONFLICT DO NOTHING`, a po konflikcie sprawdzają zapisaną kwotę. Powtórzenie nie tworzy drugiej faktury. Ta sama referencja z inną kwotą powoduje błąd. W tym przykładzie status jest wynikiem wywołania i nie jest zapisywany w dodatkowej kolumnie.

Po awarii klient ponawia żądanie. Jeśli klient nie ponowi operacji, zamówienie może pozostać bez faktury. Zobacz [testy HTTP](../tools/db/http.test.mjs).

## Gdzie wprowadzać zmiany

| Zmiana | Kod | Weryfikacja |
|---|---|---|
| Dopuszczalny zakres kwot | `apps/api/src/app.ts`, `packages/*/src/domain/` oraz ograniczenia SQL | Testy graniczne w `packages/*/tests/` |
| Obsługa odrzucenia faktury | `packages/orders/src/application/placeOrder.ts` | `packages/orders/tests/placeOrder.test.ts` |
| Wywołanie bazy | `packages/*/src/infrastructure/` | [Testy z prawdziwym PostgreSQL](database.md) |
| Dostępna operacja modułu | `src/contracts/` oraz jawny eksport w `src/index.ts` danego modułu | Kompilacja, kontrola grafu i test kontraktu |

Publiczne API udostępnia fabryki klientów i ich kontrakty. Typy baz danych, pule połączeń oraz funkcje zapisujące pozostają lokalne.
