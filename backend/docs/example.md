# Od zamówienia do faktury

`pnpm demo` składa zamówienie na tymczasowej bazie. Pomyślny wynik wygląda tak.

```json
{"orderId":"demo-001","amountCents":12990,"note":"","invoice":"issued","version":"1.0"}
```

## Kontrakt HTTP

W `POST /orders` prześlij nagłówek `Idempotency-Key` (uuid tego zapisu, ten sam przy powtórce) i JSON z polami `orderId` (1–128 znaków), `amountCents` (cena wyjściowa od 1 do 2 147 483 647 centów) i opcjonalnie `discountPct` (całkowity, od 0 do 50, domyślnie 0). Dodatkowe pola, liczby zapisane tekstem, ułamki i `null` są odrzucane, także gdy ułamek zniknąłby po [konwersji do liczby JavaScript](../apps/api/src/integer-json.ts). Limit treści to 16 KiB.

Po uruchomieniu `pnpm dev` wypróbuj rabat 50% na zamówieniu za 101 centów.

```sh
curl -i http://127.0.0.1:3000/orders \
  -H 'Content-Type: application/json' -H "Idempotency-Key: $(uuidgen)" \
  --data '{"orderId":"half-101","amountCents":101,"discountPct":50}'
```

W odpowiedzi `amountCents` oznacza należność **po rabacie**. Orders zaokrągla ją raz do pełnego centa, z połówkami w górę. Dla 50,5 centa API zwróci 51.

```json
{"orderId":"half-101","amountCents":51,"note":"","invoice":"issued","version":"1.0"}
```

To przykład lokalny dla zaufanego wywołującego. API nie sprawdza uprawnienia do zniżki. Przed udostępnieniem sklepowi pobieraj ceny z zaufanego źródła i weryfikuj rabat po stronie serwera.

| HTTP | Wynik |
| --- | --- |
| 200 | Zapisano albo rozpoznano powtórkę. Treść to obecny stan zamówienia |
| 400, 413, 415 | `INVALID_…`, `PAYLOAD_TOO_LARGE`, `UNSUPPORTED_MEDIA_TYPE`. Nic nie zapisano |
| 404 | `NOT_FOUND`. Nie ma zamówienia, nic nie zapisano |
| 409 | `SAVE_ID_REUSED`, gdy numer należy do innego zapisu, albo `ORDER_CONFLICT`, gdy pod tym `orderId` są inne dane. Nic nie zapisano |
| 410 | `GONE`. Ten zapis się udał, ale zamówienia już nie ma |
| 412 | `CHANGED` przy zmianie zamówienia. Ekran jest stary, nic nie zapisano |
| 500 | `INTERNAL_ERROR`. Wynik nieznany, powtórz pod tym samym numerem |

## Ścieżka wywołania

`pnpm card POST /orders` zestawia [scenariusze klienta](features/orders.place.md) z bieżącym kodem. Ścieżki są wyliczane z plików źródłowych.

1. [Fabryka Fastify](../apps/api/src/app.ts) przyjmuje dwa adresy połączeń i przekazuje każdemu modułowi wyłącznie jego adres. Tworzy klienta `billing` i wstrzykuje go do `orders`.
2. [placeOrder](../packages/orders/src/operations/place/execute.ts) waliduje zamówienie i wywołuje [discountedAmount](../packages/orders/src/domain/discountedAmount.ts). [Fabryka Orders](../packages/orders/src/infrastructure/createOrders.ts) zapisuje w jednej transakcji zamówienie i zlecenie faktury (`later`).
3. Po zapisie ta sama fabryka wywołuje `billing.issue` z identyfikatorem i należnością. [issueInvoice](../packages/billing/src/operations/issue/execute.ts) sprawdza je niezależnie, a pod zajętym identyfikatorem porównuje kwotę.
4. Odpowiedź czeka na fakturę najwyżej 3 sekundy, potem pokazuje `waiting`.

Orders importuje z `@app/billing` wyłącznie typ `Billing` i używa jednej metody `issue`. Należność ma typ `Payable`, więc kompilator nie przepuści ceny sprzed rabatu.

## Po awarii

| Co się dzieje | HTTP | Zamówienia | Faktury |
| --- | ---: | --- | --- |
| 100 centów i 10%, zapis faktury niedostępny | 200, `waiting` | 1 na 90 centów | 0 |
| Klient wysyła 90 centów i 0% pod tym samym `orderId` | 409 | Bez zmian | 0 |
| Baza faktur wraca, klient nic nie robi | — | Bez zmian | 1 na 90 centów |
| Klient ponawia 100 centów i 10% | 200, `issued` | Bez zmian | Bez zmian |

Serwer próbuje 8 razy przez około 6 godzin, zawsze pod tym samym numerem. Każda próba ma 30 sekund. Potem zamówienie pokazuje `stuck`, a w logu jest wiersz `ERROR`. [Jak wznowić](database.md#numery-zapisów-i-skutki). Pominięcie rabatu i jawne zero są równoważne. Zobacz [testy HTTP](../tools/db/http.test.mjs).

[Gdzie wprowadzać zmiany](../ARCHITECTURE.md#zanim-zmienisz-kod)
