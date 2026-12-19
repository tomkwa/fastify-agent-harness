# PostgreSQL i granice danych

## Demo na jednorazowej bazie

Po instalacji zależności uruchom polecenia z katalogu głównego projektu jako zwykły użytkownik systemu.

```sh
pnpm demo
pnpm test:db
```

Każde polecenie uruchamia własny serwer PostgreSQL z pakietu `embedded-postgres`. Serwer nasłuchuje na losowym porcie interfejsu `127.0.0.1`, wymaga hasła SCRAM i korzysta z nowego katalogu tymczasowego. Po zakończeniu skrypt zatrzymuje serwer i usuwa katalog. Do tego wariantu wystarczą Node, pnpm i obsługiwana platforma z prawem wykonywania binariów. PostgreSQL odmawia pracy jako root.

Skrypt startowy tworzy trzy losowe hasła. Aplikacja dostaje wyłącznie adresy dwóch połączeń aplikacyjnych w osobnym procesie. Nawet przy ustawionych w powłoce `ORDERS_DATABASE_URL` i `BILLING_DATABASE_URL` testy kierują ruch do nowej bazy.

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
- `orders` zapisuje zamówienie, potem wywołuje publiczne `billing.issue`. Po częściowej awarii można ponowić operację z tym samym identyfikatorem i kwotą. Oba zapisy mają osobne transakcje. Ta demonstracja nie zawiera trwałej kolejki ponowień.
- Wspólny proces aplikacji zna oba adresy. Ochrona PostgreSQL dotyczy aktywnego loginu. Kod kontrolujący cały proces może otworzyć drugie połączenie. Przy wymaganej izolacji nieufnego kodu rozdziel wykonanie i sekrety.

## Jak odczytać wynik testu

Test sprawdza właścicieli tabel i zgodność schematów z `tools/architecture/modules.json`. Uruchamia dwie kopie demonstracji równolegle, następnie powtarza operację. Sprawdza faktyczny stan obu tabel i reakcję na różne kwoty pod tym samym identyfikatorem.

Dla każdego z dwóch rzeczywistych loginów skrypt uruchamia 13 celowo zabronionych operacji. Każda musi zakończyć się dokładnie `SQLSTATE 42501`. Błędne hasło, brak tabeli lub błąd składni powodują porażkę testu.

| Próby na każdy login | Liczba |
| --- | ---: |
| Obcy SELECT, JOIN, UPDATE, INSERT, DELETE | 5 |
| UPDATE i DELETE własnych niezmiennych wpisów | 2 |
| Zmiana roli na obcy login lub właściciela migracji | 2 |
| CREATE TABLE w swoim schemacie i w public | 2 |
| Obcy SELECT po zmianie search_path | 1 |
| Obcy SELECT po chwilowym nadaniu samego USAGE na schemat | 1 |

Test kontroluje też zapis do nowej tabeli z sekwencją po migracji. To sprawdza, czy wdrożenie kolejnej tabeli zachowa dostęp aplikacji.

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

## Zmiana schematu

1. Dodaj plik z kolejnym numerem w `db/migrations/<moduł>/`. Użyj `BEGIN`, `SET LOCAL ROLE <moduł>_owner` i `COMMIT`.
2. Dodaj ścieżkę do `db/compose-init.sql` dla nowych wolumenów. Skrypt testowy zbiera pliki SQL automatycznie w kolejności nazw.
3. Dla istniejącej bazy zastosuj nową migrację osobno, z konta uprawnionego do przejścia na właściciela. Wykonaj ją najpierw na kopii z danymi. Bootstrap tworzy role w całym klastrze i jest przeznaczony do jednorazowego użycia na nowej bazie deweloperskiej.
4. Zaktualizuj typy Kysely i sprawdź `pnpm test:db`. Przy kolejnym module rozszerz też bootstrap, mapę tabel i scenariusze odmowy dostępu dla każdej pary modułów.
