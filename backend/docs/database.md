# PostgreSQL i granice danych

## Demo na jednorazowej bazie

Po instalacji zależności uruchom polecenia z katalogu głównego projektu jako zwykły użytkownik systemu.

```sh
pnpm demo
pnpm test:db
```

Każde polecenie uruchamia własny serwer PostgreSQL z pakietu `embedded-postgres`. Serwer nasłuchuje na losowym porcie interfejsu `127.0.0.1`, wymaga hasła SCRAM i korzysta z nowego katalogu tymczasowego. Po zakończeniu skrypt zatrzymuje serwer i usuwa katalog. Do tego wariantu wystarczą Node, pnpm i obsługiwana platforma z prawem wykonywania binariów. PostgreSQL odmawia pracy jako root.

Skrypt tworzy losowe hasło administratora i osobne hasło dla każdego modułu. Proces demonstracyjny otrzymuje wyłącznie adresy połączeń aplikacyjnych. Nawet przy ustawionych w powłoce `ORDERS_DATABASE_URL` i `BILLING_DATABASE_URL` testy kierują ruch do nowej bazy.

Oczekiwany wynik demonstracji

```json
{"orderId":"demo-001","amountCents":12990,"status":"invoiced"}
```

## Model uprawnień

| Moduł | Tabela | Właściciel bez logowania | Login aplikacji |
| --- | --- | --- | --- |
| orders | `orders.orders` | `orders_owner` | `orders_app` |
| billing | `billing.invoices` | `billing_owner` | `billing_app` |

- Loginy mają `USAGE` na własnym schemacie, `SELECT` i `INSERT` na jego tabelach oraz `USAGE` i `SELECT` na sekwencjach. Przykład potrzebuje wyłącznie dopisywania i odczytu rekordów.
- Użytkownicy aplikacji nie dziedziczą uprawnień właścicieli ani sąsiedniego modułu. Baza odrzuca nawet zapytanie z pełną nazwą cudzej tabeli. `search_path` ustala domyślną kolejność rozwiązywania nazw.
- Przy tworzeniu obiektów liczy się rola wykonująca DDL. Dlatego każda migracja wykonuje `SET LOCAL ROLE` wewnątrz transakcji. Domyślne uprawnienia z `db/00-roles.sql` działają wtedy także na przyszłych tabelach.
- `orders` zapisuje zamówienie, potem wywołuje publiczne `billing.issue`. Po częściowej awarii można ponowić operację z tym samym identyfikatorem, kwotą wyjściową i rabatem. Oba zapisy mają osobne transakcje. Ta demonstracja nie zawiera trwałej kolejki ponowień.
- Wspólny proces aplikacji zna oba adresy. Ochrona PostgreSQL dotyczy aktywnego loginu. Kod kontrolujący cały proces może otworzyć drugie połączenie. Przy wymaganej izolacji nieufnego kodu rozdziel wykonanie i sekrety.

## Jak odczytać wynik testu

Test sprawdza właścicieli tabel i zgodność schematów z `tools/architecture/modules.json`. Uruchamia dwie kopie demonstracji równolegle, następnie powtarza operację. Sprawdza faktyczny stan obu tabel i reakcję na różne kwoty pod tym samym identyfikatorem.

Moduły, loginy i schematy test bierze z rejestru, a tabele każdego schematu z katalogu PostgreSQL po migracjach. Każdy login jest sprawdzany wobec każdej tabeli każdego innego modułu. Moduł bez tabeli albo tabela poza schematami modułów kończą test błędem. Każda zabroniona operacja musi zakończyć się dokładnie `SQLSTATE 42501`. Błędne hasło, brak tabeli lub błąd składni powodują porażkę testu.

| Próby na każdy login | Liczba |
| --- | ---: |
| Obcy SELECT, JOIN, UPDATE, INSERT, DELETE | 5 na obcą tabelę |
| UPDATE i DELETE własnych niezmiennych wpisów | 2 na własną tabelę |
| Zmiana roli na obcy login | 1 na obcy moduł |
| Zmiana roli na właściciela migracji | 1 |
| CREATE TABLE w swoim schemacie i w public | 2 |
| Obcy SELECT po zmianie search_path | 1 na obcą tabelę |
| Obcy SELECT po chwilowym nadaniu samego USAGE na schemat | 1 na obcą tabelę |

Test kontroluje też zapis do nowej tabeli z sekwencją po migracji. To sprawdza, czy wdrożenie kolejnej tabeli zachowa dostęp aplikacji.

Na końcu [test](../tools/db/test.mjs) sprawdza efektywne uprawnienia każdego loginu do tabel i kolumn w schematach modułów, w tym nadane przez `PUBLIC`. Dopuszcza tylko `SELECT` i `INSERT` we własnym schemacie. Nadmiarowe prawo, np. `TRUNCATE` albo `UPDATE` jednej kolumny, powoduje błąd. Wynik wskazuje login, uprawnienie, tabelę i ewentualnie kolumny. Zatwierdzony wyjątek wpisz jako dokładny wiersz oczekiwanego wyniku w porównaniu `excess`. Pozostałe próby odmowy nadal obowiązują.

## Opcjonalna baza deweloperska w Docker Compose

Dla ręcznej pracy na trwałym wolumenie dostępny jest `compose.yaml`. Użyj świeżego projektu Compose oraz niezajętego portu 55432. Polecenia poniżej zakładają powłokę Bash, OpenSSL i Docker Compose v2. Wykonaj je w tej samej sesji. Zachowaj wygenerowany plik poza repozytorium, jeśli zamierzasz wrócić do tej bazy.

```sh
DB_ENV="$(mktemp)"
printf 'POSTGRES_PASSWORD=%s\nORDERS_PASSWORD=%s\nBILLING_PASSWORD=%s\n' \
  "$(openssl rand -hex 24)" "$(openssl rand -hex 24)" "$(openssl rand -hex 24)" > "$DB_ENV"
printf 'Plik do ponownego użycia  %s\n' "$DB_ENV"
(
  set -a
  . "$DB_ENV"
  set +a
  docker compose up -d --wait db
)
pnpm exec tsc -b
(
  . "$DB_ENV"
  ORDERS_DATABASE_URL="postgresql://orders_app:${ORDERS_PASSWORD}@127.0.0.1:55432/starter" \
  BILLING_DATABASE_URL="postgresql://billing_app:${BILLING_PASSWORD}@127.0.0.1:55432/starter" \
    node apps/api/dist/demo.js
)
docker compose --env-file "$DB_ENV" down
```

Polecenie `down` pozostawia wolumen z danymi. Gdy uruchomisz bazę ponownie, użyj tego samego pliku haseł. Skrypty inicjalizacyjne obrazu PostgreSQL wykonują się tylko na pustym wolumenie. Zmiana zmiennej środowiskowej nie obraca hasła istniejącej roli. Nie umieszczaj pliku, haseł ani adresów w repozytorium.

## Aktualizacja bazy sprzed wprowadzenia rabatów

[Druga migracja Orders](../db/migrations/orders/002-order-discount.sql) dodaje `original_amount_cents` i `discount_pct` w tabeli `orders.orders`. Stare wiersze dostają dotychczasową kwotę i 0%. Kolumna `amount_cents` przechowuje należność końcową. Billing nadal dostaje tylko identyfikator i tę należność.

Dla istniejącej bazy z samą migracją 001 zaplanuj przerwę w zapisie. Migracja aktualizuje całą tabelę i wymaga blokady. Stary kod nie podaje nowych wymaganych kolumn.

1. Przećwicz aktualizację na kopii danych. Zatrzymaj ruch, dokończ żądania i wykonaj kopię do odtworzenia.
2. Kontem uprawnionym do przełączenia na `orders_owner` uruchom raz `psql -v ON_ERROR_STOP=1 -f db/migrations/orders/002-order-discount.sql` z parametrami połączenia wskazującymi właściwą bazę.
3. Uruchom nową wersję i sprawdź ponowienie historycznego zamówienia z rabatem 0%. Wznów ruch po weryfikacji. [Test HTTP](../tools/db/http.test.mjs) tworzy historyczny rekord przed migracją i sprawdza jego ponowienie po aktualizacji.

Przed wznowieniem ruchu możesz wrócić do zgodnej wersji aplikacji i bazy z kopii. Po przyjęciu nowych zamówień zachowaj ich dane i uzgodnij zapisy przed odtworzeniem. Sam powrót do starej wersji aplikacji uniemożliwi nowe zapisy.

## Zmiana schematu

1. Dodaj plik z kolejnym numerem w `db/migrations/<moduł>/`. Użyj `BEGIN`, `SET LOCAL ROLE <moduł>_owner` i `COMMIT`.
2. Dodaj ścieżkę do `db/compose-init.sql` dla nowych wolumenów. Skrypt testowy najpierw migruje moduły, od których zależy dany moduł. W każdym katalogu wykonuje pliki SQL w kolejności nazw.
3. Dla istniejącej bazy zastosuj nową migrację osobno, z konta uprawnionego do przejścia na właściciela. Wykonaj ją najpierw na kopii z danymi. Bootstrap tworzy role w całym klastrze i jest przeznaczony do jednorazowego użycia na nowej bazie deweloperskiej.
4. Zaktualizuj typy Kysely i sprawdź `pnpm test:db`. Przy kolejnym module rozszerz bootstrap i Compose według [kroków dodania modułu](../.agents/skills/create-module/SKILL.md#add-a-module). Testy bazy biorą moduły z rejestru, a tabele z katalogu PostgreSQL.
