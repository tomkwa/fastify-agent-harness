# Od zamówienia do faktury

Uruchom `pnpm demo` po instalacji zależności. Skrypt tworzy tymczasową bazę, uruchamia aplikację, po czym usuwa bazę. Pomyślny wynik wygląda tak.

```json
{"orderId":"demo-001","amountCents":12990,"status":"invoiced"}
```

Kwota jest całkowitą liczbą centów. Oba moduły akceptują wartości od 1 do 2 147 483 647 włącznie, zgodnie z dodatnim zakresem kolumny PostgreSQL `integer`. Identyfikator nie może być pusty ani składać się z samych białych znaków.

## Kontrakt HTTP

W `POST /orders` prześlij JSON z polami `orderId` (1–128 znaków, przynajmniej jeden niebędący białym znakiem, bez NUL i niesparowanych surogatów) i `amountCents` (cena wyjściowa). Opcjonalne `discountPct` jest liczbą całkowitą od 0 do 50. Brak pola oznacza 0%. Dodatkowe pola, liczby zapisane tekstem, ułamki procenta i `null` są odrzucane. Limit treści to 16 KiB. Obie trasy sprawdzają [zapis liczb w JSON](../apps/api/src/integer-json.ts). Na przykład `100e-2` oznacza jeden. Rabat `1e-500` zostanie odrzucony, choć po konwersji do liczby JavaScript dałby zero.

Po uruchomieniu `pnpm dev` wypróbuj rabat 50% na zamówieniu za 101 centów.

```sh
curl -i http://127.0.0.1:3000/orders \
  -H 'Content-Type: application/json' \
  --data '{"orderId":"half-101","amountCents":101,"discountPct":50}'
```

W odpowiedzi `amountCents` oznacza należność **po rabacie**. Orders zaokrągla ją raz do pełnego centa, z połówkami w górę. Dla 50,5 centa API zwróci 51.

```json
{"orderId":"half-101","amountCents":51,"status":"invoiced"}
```

To przykład lokalny dla zaufanego wywołującego. API nie sprawdza uprawnienia do zniżki. Przed udostępnieniem sklepowi pobieraj ceny z zaufanego źródła i weryfikuj rabat po stronie serwera.

| HTTP | Wynik |
| --- | --- |
| 200 | Przyjęto lub powtórzono zamówienie |
| 400 | `INVALID_ORDER` dla nieprawidłowego JSON lub danych |
| 409 | `ORDER_CONFLICT` przy zmianie kwoty wyjściowej lub rabatu pod tym samym kluczem albo niespójnej kwocie faktury |
| 413 | `PAYLOAD_TOO_LARGE` |
| 415 | `UNSUPPORTED_MEDIA_TYPE` |
| 500 | `INTERNAL_ERROR` m.in. dla błędu zapisu |

## Ścieżka wywołania

`pnpm card POST /orders` zestawia [scenariusze klienta](features/orders.place.md) z bieżącym kodem. Ścieżki są wyliczane z plików źródłowych.

1. [Fabryka Fastify](../apps/api/src/app.ts) przyjmuje dwa adresy połączeń i przekazuje każdemu modułowi wyłącznie jego adres. Tworzy klienta `billing` i wstrzykuje go do `orders`.
2. [placeOrder](../packages/orders/src/operations/place/execute.ts) waliduje zamówienie, wywołuje [discountedAmount](../packages/orders/src/domain/discountedAmount.ts) i zapisuje kwotę wyjściową, rabat i wynik w `orders.orders`. Do `billing.issue` trafiają jedynie identyfikator oraz należność.
3. [issueInvoice](../packages/billing/src/operations/issue/execute.ts) niezależnie sprawdza poprawność danych i porównuje kwotę z wynikiem zapisu do `billing.invoices`.
4. Po udanym wystawieniu faktury zamówienie otrzymuje w odpowiedzi status `invoiced`. Fastify zamyka obie pule w hooku onClose przy zatrzymaniu serwera.

Moduł zamówień importuje z `@app/billing` wyłącznie typ `Billing`. W [fabryce Orders](../packages/orders/src/infrastructure/createOrders.ts) port wymaga jednej metody `issue`. Do `placeOrder` trafia węższa funkcja `Issue` przyjmująca `payableCents` typu `Payable`. Fabryka przekazuje tę należność do `Billing.issue` pod nazwą `amountCents`. Taki import typu pozostaje zależnością architektoniczną, chociaż znika ze skompilowanego JavaScriptu.

## Ponowienie po awarii

Zapisy obu modułów mają osobne transakcje. Jeśli pierwszy zapis zawiedzie, żaden wiersz nie powstanie. Jeśli drugi zawiedzie, zamówienie pozostaje w bazie. Klient odpowiada za ponowienie pierwotnego żądania.

| Żądanie z tym samym ID | HTTP | Zamówienia | Faktury |
| --- | ---: | --- | --- |
| 100 centów i 10%, zapis faktury niedostępny | 500 | 1 na 90 centów | 0 |
| Po naprawie klient wysyła 90 centów i 0% | 409 | Bez zmian | 0 |
| Klient ponawia 100 centów i 10% | 200 | Bez zmian | 1 na 90 centów |
| Ponownie 100 centów i 10% | 200 | Bez zmian | Bez zmian |

Adaptery używają `INSERT … ON CONFLICT DO NOTHING`. Po konflikcie Orders porównuje kwotę wyjściową, procent i kwotę końcową. Billing porównuje kwotę faktury. Pominięcie rabatu i jawne zero są równoważne. Zobacz [testy HTTP](../tools/db/http.test.mjs).

## Gdzie wprowadzać zmiany

| Zmiana | Kod | Weryfikacja |
|---|---|---|
| Dopuszczalny zakres kwot | `apps/api/src/pricing.ts`, `packages/*/src/domain/` oraz ograniczenia SQL | Testy graniczne w `packages/*/tests/` |
| Zaokrąglanie należności | `packages/orders/src/domain/discountedAmount.ts` | `pnpm test:http` i testy Orders |
| Obsługa odrzucenia faktury | `packages/orders/src/operations/place/execute.ts` | `packages/orders/tests/placeOrder.test.ts` |
| Wywołanie bazy | `packages/*/src/operations/*/postgres.ts` | [Testy z prawdziwym PostgreSQL](database.md) |
| Dostępna operacja modułu | `src/contracts/` oraz jawny eksport w `src/index.ts` danego modułu | Kompilacja, kontrola grafu i test kontraktu |

Publiczne API udostępnia fabryki klientów i ich kontrakty. Typy baz danych, pule połączeń oraz funkcje zapisujące pozostają lokalne.
