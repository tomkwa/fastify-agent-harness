# Walidacja rabatu w zamówieniach

T1 zmienia granicę i komunikat błędu w `packages/orders/src/domain/validateOrder.ts` oraz przypadki w `packages/orders/tests/placeOrder.test.ts`. T2 ustawia tę samą granicę w `apps/api/src/app.ts`, rozszerza `tools/db/http.test.mjs` i uaktualnia `README.md`, `docs/example.md` oraz `docs/native.md`. Łącznie siedem plików. Brak zmian w bazie, adapterach i obliczeniach.

## Wyniki przed poprawką i po niej

Przed edycją kodu uruchomiono zmienione testy. W `pnpm exec vitest run packages/orders/tests` trzy z 33 nie przeszły. W `pnpm test:http` cztery podtesty miały błędny status, a z testem nadrzędnym wynik wynosił 17/22. Po zmianie powtórzono oba polecenia z wynikiem 33/33 i 22/22. W teście HTTP korzystano z tymczasowej bazy PostgreSQL, oddzielnych ról i audytu nowych zapisów.

| Kryterium | RED przed zmianą | GREEN po zmianie |
| --- | --- | --- |
| AC1 | Przypadki dodatnie działały już wcześniej. Test 41% w tej samej sekwencji zablokował sprawdzenie ponownego użycia ID. | Przy 40% z 1000 centów pozostało 600. Zapis zamówienia i faktury potwierdzony. Poprawne wyniki dla 1 centa, 2 centów przy 25%, maksimum int4, braku rabatu i zera. |
| AC2 | Dla 150 centów przy 41%, 49% i 50% moduł zwrócił odpowiednio 89, 77 i 75 centów zamiast błędu. Nowe żądanie z 41% dało 200. | Moduł zwraca RangeError bez wywołania zapisu i faktury. HTTP odrzuca m.in. 40,5%, 41%, 50%, 51% i tekst, zwracając 400 INVALID_ORDER. |
| AC3 | Oba ponowienia dawnych zamówień z 50%, z fakturą i bez, dały 200. | Oba dają 400. Stan obu tabel pozostał ten sam, bez nowych zapisów. Dwukrotne odrzucenie 41% nie zajęło identyfikatora, a po przyjęciu 40% kolejne 41% nadal dało 400. |
| AC4 | Równoległe żądania i konflikty dozwolonych wartości działały. Błędne 200 przy 50% uniemożliwiło dojście do sprawdzenia zmiany historycznego rabatu. | Zmiana 50% na 40% daje 409 bez nadpisania. Zachowano jedną parę rekordów przy powtórkach oraz 409 przy różnej cenie lub rabacie mimo takiej samej należności. |
| AC5 | Po awarii fakturowania zmiana rabatu na 41% zwracała 409. Odmowy zapisu nadal dawały 500. | Po awarii żądanie z 41% daje 400, faktura nie powstaje. Ponowienie pierwotnego rabatu 10% uzupełnia tylko fakturę. Odmowa zapisu zamówienia zostawia obie tabele bez nowych wpisów. |

## Kontrole i ograniczenia

`pnpm check:fast` i `pnpm check:task` przeszły. `pnpm flow POST /orders` po zmianie potwierdził dotychczasowe wywołania w TypeScript. Indeks Graphify po edycji jest nieaktualny, więc wywołania sprawdzono również w bieżącym kodzie.

Dawne zamówienia ponad limit nie mogą dostać brakującej faktury przez ponowienie. Bezpośrednie zapisy SQL pozostają poza zakresem. Sprawdzenia wykonano lokalnie, bez wdrożenia na zewnętrzne środowisko.

`pnpm factory prove order-discount-cap` uruchomiło pełne `verify` dla wersji z indeksu i zapisało wynik w `proof.json`. Przeszły kontrole kodu, 45 testów jednostkowych łącznie, 125 testów mechanizmów projektu, weryfikacja uprawnień PostgreSQL (26 odmów z SQLSTATE 42501) i 22 testy HTTP. Stryker wykrył 78 z 78 mutacji w badanych warstwach domeny i aplikacji.
