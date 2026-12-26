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
{"orderId":"demo-001","amountCents":12990,"note":"","invoice":"issued","version":"1.0"}
```

## Model uprawnień

| Moduł | Tabela | Właściciel bez logowania | Login aplikacji |
| --- | --- | --- | --- |
| orders | `orders.orders`, `saves`, `effects` | `orders_owner` | `orders_app` |
| billing | `billing.invoices`, `saves`, `effects` | `billing_owner` | `billing_app` |

- Loginy mają `USAGE` na własnym schemacie, `SELECT` i `INSERT` na jego tabelach oraz `USAGE` i `SELECT` na sekwencjach. `UPDATE` dostają na liczniki wersji, stan skutków i kolumny nazwane w migracji, np. `note`.
- Wersję dokumentu podbija sama baza, także przy imporcie i ręcznym SQL. Zapis aplikacji do dokumentu, którego nie zgłosił, baza odrzuca. Zgłaszanie opisuje [przykład notatki](operations.md#operacja-która-zapisuje), a mechanizm komentarze w [01-documents.sql](../db/01-documents.sql).
- Użytkownicy aplikacji nie dziedziczą uprawnień właścicieli ani sąsiedniego modułu. Baza odrzuca nawet zapytanie z pełną nazwą cudzej tabeli. `search_path` ustala domyślną kolejność rozwiązywania nazw.
- Przy tworzeniu obiektów liczy się rola wykonująca DDL. Dlatego każda migracja wykonuje `SET LOCAL ROLE` wewnątrz transakcji. Domyślne uprawnienia z `db/00-roles.sql` działają wtedy także na przyszłych tabelach.
- Wspólny proces aplikacji zna oba adresy. Ochrona PostgreSQL dotyczy aktywnego loginu. Kod kontrolujący cały proces może otworzyć drugie połączenie. Przy wymaganej izolacji nieufnego kodu rozdziel wykonanie i sekrety.

## Jak odczytać wynik testu

Test bierze moduły, loginy i schematy z rejestru, a tabele z katalogu PostgreSQL po migracjach. Uruchamia demonstrację dwa razy równolegle i trzeci raz potem, i sprawdza stan obu tabel. Każdy login próbuje czytać i zmieniać każdą tabelę każdego innego modułu, przejść na cudzą rolę, zmienić i skasować własne wpisy oraz tworzyć tabele. Każda próba musi zakończyć się dokładnie `SQLSTATE 42501`. Błędne hasło, brak tabeli, błąd składni, moduł bez tabeli i tabela poza schematami modułów to porażka testu. Osobna próba sprawdza, że tabela dodana później zachowa dostęp aplikacji.

Na końcu [test](../tools/db/test.mjs) sprawdza efektywne uprawnienia każdego loginu do tabel i kolumn w schematach modułów, w tym nadane przez `PUBLIC`. Nadmiarowe prawo, np. `TRUNCATE` albo `UPDATE` jednej kolumny, powoduje błąd z nazwą loginu, tabeli i kolumn. Prawo z migracji dopisz jako dokładny wiersz w porównaniu `excess`.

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

## Aktualizacja istniejącej bazy

Baza ze starego szablonu dostaje kolejno pliki, których jeszcze nie ma. Przećwicz to na kopii danych.

1. Zatrzymaj wszystkie stare serwery i wykonaj kopię do odtworzenia. Stary kod nie zleca faktur, więc jego zamówienia zostałyby bez nich.
2. Uruchom raz, każdy przez `psql -v ON_ERROR_STOP=1 -f`: `db/migrations/orders/002-order-discount.sql` (jeśli go brakuje), potem **jako administrator** `db/01-documents.sql`, na końcu `db/migrations/billing/002-saving.sql` i `db/migrations/orders/003-saving.sql`.
3. Uruchom nową wersję. Stare zamówienia otwierają się z wersją `1.0`. Serwer zleca fakturę dla każdego, a Billing rozpoznaje te, które już ma, więc powstają tylko brakujące.

[Test aktualizacji](../tools/db/upgrade.test.mjs) robi to samo na bazie z danymi. Po przyjęciu nowych zapisów nie odtwarzaj kopii bez ich uzgodnienia.

## Numery zapisów i skutki

`<moduł>.saves` pamięta numer każdego zapisu i rośnie bez końca. Numery starsze niż 30 dni możesz kasować jako właściciel schematu: `DELETE FROM orders.saves WHERE saved_at < now() - interval '30 days'`. Strona trzyma niedokończony zapis 7 dni, a serwer ponawia skutek około 6 godzin, więc nikt już o nie nie zapyta. Nawet spóźniona powtórka niczego nie zapisze drugi raz: zmianę zatrzyma stara wersja, a tworzenie zajęty identyfikator. Dostanie tylko odmowę zamiast potwierdzenia.

`<moduł>.effects` nie kasuj, bo dokument pokazuje z niej stan skutku. Skutek `stuck` wznów po usunięciu przyczyny. Przy płatności sprawdź najpierw u operatora, czy nie przeszła, bo może pamiętać numer tylko przez dobę: `UPDATE orders.effects SET status = 'waiting', attempts = 0, due_at = now() WHERE id = '…' AND status = 'stuck'`.

## Zmiana schematu

1. Dodaj plik z kolejnym numerem w `db/migrations/<moduł>/`. Użyj `BEGIN`, `SET LOCAL ROLE <moduł>_owner` i `COMMIT`. Każdą nową tabelę zgłoś jako [dokument, część albo nazwany wyjątek](operations.md#operacja-która-zapisuje).
2. Dodaj ścieżkę do `db/compose-init.sql` dla nowych wolumenów. Skrypt testowy najpierw migruje moduły, od których zależy dany moduł. W każdym katalogu wykonuje pliki SQL w kolejności nazw.
3. Dla istniejącej bazy zastosuj nową migrację osobno, z konta uprawnionego do przejścia na właściciela. Wykonaj ją najpierw na kopii z danymi. Bootstrap tworzy role w całym klastrze i jest przeznaczony do jednorazowego użycia na nowej bazie deweloperskiej.
4. Zaktualizuj typy Kysely i sprawdź `pnpm test:db`. Przy kolejnym module rozszerz bootstrap i Compose według [kroków dodania modułu](../.agents/skills/create-module/SKILL.md#add-a-module). Testy bazy biorą moduły z rejestru, a tabele z katalogu PostgreSQL.
