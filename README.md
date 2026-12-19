# Fastify · modularny monolit TypeScript

Jeden proces API, dwa moduły i dwie role PostgreSQL. `POST /orders` waliduje żądanie, zapisuje zamówienie i czeka na wystawienie faktury. Moduły wywołują się bezpośrednio w Node.js, bez kolejki i workerów. Fastify jest zależnością wyłącznie warstwy HTTP.

[Przepływ i jego ograniczenia](docs/flow.md) · [Testy oraz próby z agentami](docs/verification.md) · [Konfiguracja klientów](docs/hooks.md) · [Graphify MCP](docs/graph-mcp.md) · [Procedury Addy’ego](docs/addy/README.md)

## Uruchomienie

Użyj Node 24 od wersji 24.14, pnpm 11.25.0 i Git na Linuxie, macOS lub w WSL. PostgreSQL wymaga zwykłego użytkownika systemowego. Gdy brakuje pnpm, wykonaj `npm install --global pnpm@11.25.0`. Rozpakuj również ukryte katalogi. Otwórz katalog z tym README, przejrzyj hooki i pomiń `git init`, jeśli repozytorium już istnieje.

```sh
git init
pnpm install --frozen-lockfile
pnpm hooks:install
pnpm flow POST /orders
pnpm dev
```

W drugim terminalu wyślij żądanie.

```sh
curl -i http://127.0.0.1:3000/orders \
  -H 'Content-Type: application/json' \
  --data '{"orderId":"demo-001","amountCents":12990}'
```

Oczekiwany wynik to HTTP 200 i następująca treść.

```json
{"orderId":"demo-001","amountCents":12990,"status":"invoiced"}
```

Powtórz żądanie. Ten sam identyfikator i kwota dają tę samą odpowiedź. Zmień kwotę przy tym samym identyfikatorze, aby zobaczyć 409. Jeżeli port jest zajęty, użyj `PORT=3001 pnpm dev`. Serwer nasłuchuje na localhost. Ctrl+C zatrzymuje demo i usuwa tymczasową bazę, a pnpm może zgłosić przerwanie polecenia. Do jednorazowego wywołania tego samego handlera bez otwierania portu HTTP użyj `pnpm demo`.

Do własnej bazy zastosuj [role i migracje](docs/database.md), ustaw `ORDERS_DATABASE_URL` oraz `BILLING_DATABASE_URL`, następnie uruchom `pnpm build` i `pnpm start`. W tym wariancie baza jest zewnętrzna. Starter nie zapewnia uwierzytelnienia użytkowników i nie powinien być udostępniany publicznie bez dodatkowych zabezpieczeń.

## Co agent widzi przed edycją

Wypróbuj w Codex lub Claude Code z włączonymi hookami. Nagłówek musi zaczynać wiadomość.

```text
[flow POST /orders]
Prześledź zapis od handlera do bazy. Co zostanie po awarii drugiego zapisu?
Potwierdź to testem na tymczasowej bazie. Nie zmieniaj kodu.
```

Hook dokłada [raport](docs/flow-context.json). Cursor i agenci otrzymujący zwykłe polecenie mają w instrukcji uruchomienie `pnpm flow` i `pnpm flow POST /orders`. Gdy zadanie dotyczy jednej operacji, użyj np. `[feature orders place billing]` albo `pnpm brief orders place billing` i przeczytaj [procedurę wdrożenia](docs/factory.md). Zwykła rozmowa zależy od zastosowania instrukcji projektu przez model.

```mermaid
flowchart TD
    A["Fastify · POST /orders"] --> O["Orders.place → placeOrder"]
    O --> V["validateOrder"]
    O --> S["1 · save"]
    S --> T["orders.orders"]
    O --> B["2 · Billing.issue → issueInvoice"]
    B --> W["validateInvoice"]
    B --> R["record"]
    R --> I["billing.invoices"]
```

**Zapisy mają osobne transakcje.** Awaria fakturowania po zapisie zamówienia zwraca 500. Po usunięciu przyczyny ponów ten sam identyfikator i kwotę. Klient odpowiada za ponowienie. [Przykład i semantyka błędów](docs/example.md).

## Indeksowanie

Dołączony indeks Graphify działa od razu z `brief`, `impact` i `flow`. Analiza TypeScript zawsze czyta bieżący kod. Przy nieaktualnym indeksie pomija dodatkowe wskazówki. Do automatycznej przebudowy grafu, natywnych zapytań lub MCP zainstaluj [uv](https://docs.astral.sh/uv/getting-started/installation/) i uruchom

```sh
pnpm graph:setup
pnpm graph:query "POST /orders"
pnpm test:graph:live
pnpm graph:watch
```

Obserwator to opcjonalne narzędzie deweloperskie w osobnym terminalu. Możesz używać ręcznego `pnpm graph:refresh` po zmianach. [Jak działa Graphify](docs/graphify.md) · [Lokalne MCP dla trzech klientów](docs/graph-mcp.md).

## Sprawdzenie projektu

```sh
pnpm test:http
pnpm verify
```

Pierwsza komenda sprawdza realne żądania TCP i potwierdza w PostgreSQL kolejność zapisów oraz użyte loginy. Druga obejmuje także typy, lint, granice modułów, ścieżkę żądania, testy negatywne, role DB i testy mutacyjne. Działa bez instalacji Pythona. Zestaw integracyjny natywnego Graphify uruchom osobno jak wyżej.

## Codzienna praca

| Komenda | Zakres |
| --- | --- |
| `pnpm flow` | Trasy Fastify rozpoznane w projekcie |
| `pnpm flow POST /orders --json` | Pochodzenie wywołań, deklaracje typów, miejsce wstrzyknięcia i możliwe operacje SQL |
| `pnpm check:flow` | Sprawdza kontrakty publiczne oraz kolejność miejsc zapisu |
| `pnpm test:flow` | Testy analizy semantycznej, obu hooków i zmienionych wariantów kodu |
| `pnpm test:http` | Rzeczywiste HTTP, audyt PostgreSQL, błędy i dwa kontrolowane uszkodzenia |
| `pnpm brief orders invoiceTotal billing` | Kontekst dwóch modułów, bez zmian w plikach |
| `pnpm impact billing issue` | Powiązane wywołania, pliki testowe i moduły importujące fasadę |
| `pnpm graph:status` | Rodzaj i aktualność indeksu Graphify |
| `pnpm graph:query "validateOrder"` | Natywne przeszukiwanie po `pnpm graph:setup` |
| `pnpm test:graph` | Testy integracji z briefem i zachowania w razie uszkodzenia indeksu |
| `pnpm test:graph:live` | Osobne testy ekstraktora, obserwacji zmian i MCP po `pnpm graph:setup` |
| `pnpm test:brief` | Sprawdzenie generatora i zdarzeń UserPromptSubmit |
| `pnpm check:fast` | Kontrola polityki i Oxlint podczas pracy |
| `pnpm check:task` | Pełne `pnpm check` na koniec jednego zachowania |
| `pnpm check:full` | Alias do `pnpm verify` z bazą, testami zabezpieczeń i mutacjami |
| `pnpm check` | Główna kontrola. Uruchamia równolegle niezależne kroki i wypisuje czas każdego z nich |
| `pnpm check:architecture` | Sprawdza rejestr modułów, AST, schemat migracji i graf dependency-cruiser |
| `pnpm graph > graph.mmd` | Generuje diagram Mermaid z rzeczywistych importów produkcyjnych |
| `pnpm check:types` | Kompiluje pakiety przez project references, sprawdza typy testów i narzędzi TS |
| `pnpm check:lint` | Oxlint z analizą typów, konfiguracją Cloudflare i lokalnymi regułami |
| `pnpm check:dead` | Knip w trybie pełnym i produkcyjnym |
| `pnpm check:duplicates` | JSCPD dla kodu produkcyjnego. Raport w `reports/duplicates/` |
| `pnpm test` | Vitest bez bazy |
| `pnpm test:hooks` | Testy komunikatów i warunków zakończenia pętli oraz integracji z Git |
| `pnpm test:harness` | Uszkodzone warianty projektu w katalogu tymczasowym, w tym testy hooków, uprawnień i mutacji |
| `pnpm test:db` | Przepływ od zamówienia do faktury na PostgreSQL i kontrola uprawnień obu loginów |
| `pnpm test:mutation --force` | Wszystkie mutacje domeny i aplikacji, z pominięciem cache. Raport w `reports/mutation/mutation.html` |
| `pnpm verify` | `check`, `test:harness`, `test:db`, `test:http` i Stryker z trybem przyrostowym |

## Agenci i Git

1. Otwórz projekt w wybranym kliencie i zaakceptuj sprawdzone hooki repozytorium. W Codex i Claude Code sprawdź `/hooks`, w Cursor ustawienia Hooks. [Instrukcja aktywacji i diagnostyki](docs/hooks.md).
2. Wybierz [jedną z 13 procedur](docs/skills.md). Instrukcje dla agentów i komunikaty naprawcze są po angielsku. Źródła są w `.agents/skills/`. Po ich zmianie uruchom `pnpm skills:sync` i zatwierdź również kopie Claude Code.
3. Po edycji hook sprawdza pliki źródłowe. Pod koniec tury z niezapisanymi w Git zmianami sprawdza `pnpm check:agent`. Po błędzie może poprosić o jedną dodatkową próbę. Lokalny pre-commit sprawdza lint plików z indeksu, a pre-push uruchamia `pnpm check`.

Przykładowe pierwsze zadanie dla agenta

> Użyj procedury implement-feature. Dodaj do billing odczyt kwoty faktury po orderId. Wystaw operację przez kontrakt Billing. Przetestuj istniejącą i brakującą fakturę. Zachowaj izolację modułów. Uruchom pnpm check i pnpm test:db.

## Ochrona zmian na GitHubie

[Workflow](.github/workflows/quality.yml) używa czystej instalacji i rzeczywistych testów na runnerze Ubuntu. Uruchamia się dla PR, kolejki scalania, push do main lub master, raz w tygodniu i na żądanie.

Tylko w trybie ręcznym oraz tygodniowym uruchamia się też osobne zadanie `graphify` z prawdziwym ekstraktorem i MCP. Testy obsługi grafu bez Pythona są częścią zwykłego `verify`.

Po utworzeniu repozytorium wygeneruj `.github/CODEOWNERS` poleceniem `pnpm run owners @org/team`, zastępując argument istniejącym zespołem albo użytkownikiem z prawem zapisu. Generator odmawia nadpisania pliku. Zatwierdź wynik. W GitHub Rulesets dla gałęzi domyślnej wymagaj PR, zatwierdzenia przez właściciela kodu i zielonego zadania `verify`. Zablokuj pomijanie tych reguł dla kont agentów. Jeżeli wymagana jest akceptacja niezależna od autorów, wybierz innego właściciela z uprawnieniami do przeglądu.

Bez tych ustawień zmiany mogą ominąć lokalne hooki, a osoba mogąca zmienić sam workflow może go osłabić. Do repozytoriów o wyższych wymaganiach przenieś wymagany workflow do zaufanego repozytorium organizacji.
