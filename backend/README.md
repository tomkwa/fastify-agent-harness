# Fastify Factory · od wiadomości w czacie do PR

[Mapa odpowiedzialności](ARCHITECTURE.md) · [Dodanie operacji](docs/operations.md) · [Reguły importów](docs/architecture.md) · [Jak czytać kartę operacji](docs/flow.md)

## Przygotuj projekt

Jeśli masz klon dystrybucji z katalogiem `backend/`, wyeksportuj sam starter. W katalogu głównym klonu wykonaj poniższe polecenia. Wybierz nowy katalog poza innymi repozytoriami Git.

```sh
mkdir ../my-project && git archive HEAD:backend | tar -x -C ../my-project
cd ../my-project
```

Jeśli pobierasz ZIP dystrybucji, rozpakuj go poza repozytorium Git i wejdź do katalogu `backend`. Zachowaj ukryte pliki i katalogi. W obu wariantach otwórz w edytorze katalog z `AGENTS.md` i `pnpm-workspace.yaml`. Inicjalizacja w podkatalogu klonu zatrzyma się z komunikatem `[SETUP] A parent directory is already a Git repository.`

Potrzebujesz Git, Node 24 od wersji 24.14 i pnpm 11.25.0. Użyj Linuxa, macOS lub WSL. Przy pierwszym uruchomieniu możesz [zlecić przygotowanie agentowi](#zacznij-w-t3-code) albo [wykonać polecenia ręcznie](#opcjonalne-uruchomienie-ręczne).

## Wypróbuj podgląd ceny

Po uruchomieniu przykładowego API przez `pnpm dev` wyślij żądanie z drugiego okna.

```sh
curl -sS http://127.0.0.1:3000/orders/quote -H 'content-type: application/json' -d '{"amountCents":101,"discountPct":50}'
```

Oczekiwany wynik to `{"amountCents":51}`. [Wycena](docs/features/orders.quote.md) nie zapisuje zamówienia ani faktury. Nie gwarantuje ceny na przyszłość. Do zakupu użyj ponownie kwoty 101 oraz rabatu 50. Polecenie `pnpm card POST /orders/quote` pokazuje reguły i miejsca testów.

## Zacznij w T3 Code

1. Otwórz [przygotowany katalog](#przygotuj-projekt) w lokalnym wątku.
2. Wybierz zalogowany Codex albo Claude Code z dostępem do narzędzi projektu i subagentów. Przejrzyj [hooki](docs/hooks.md) oraz akcje projektu i zaakceptuj te, którym ufasz. Jeśli projekt ma już własną historię Git, możesz użyć nowego worktree.
3. Napisz w czacie, co ma się zmienić.

> Zrób mi taki feature, żeby nowe zamówienia akceptowały maksymalnie 40% rabatu. Zachowaj możliwość identycznego ponowienia starych zamówień do 50%, także po awarii wystawiania faktury.

Agent zacznie od prześledzenia `POST /orders` i `POST /orders/quote`. Trzeba ustalić też granicę rabatu w wycenie. W specyfikacji ustali, co ma się stać, gdy klient ponowi żądanie z inną ceną lub innym rabatem. [Historyczne wyniki tego pilota](docs/pilot.md) są dostępne osobno.

**Na początku ustalacie wszystko, potem agent pracuje sam.** Najpierw wyjaśnia z Tobą [wszystkie wątpliwości](docs/factory-loop.md#jedna-decyzja-specyfikacja) i pokazuje specyfikację. Gdy odpowiesz np. „Akceptuję”, pisze plan, testy i kod, zleca recenzje, otwiera PR i go scala, bez kolejnych pytań. Pytanie lub prośba o poprawki pozostawia decyzję otwartą. Agent sam obsługuje polecenia, identyfikatory i recenzje.

- Pytanie „Jak działa naliczanie rabatu?” prowadzi wyłącznie do analizy.
- Zwykła zmiana przechodzi siedem etapów. Przy podwyższonym ryzyku (`high`), np. zmianie kwot, jest ich osiem. Agent pisze wtedy testy przed kodem, uruchamia je na dotychczasowej wersji i zleca ich niezależną recenzję. Po pozytywnej ocenie wdraża po jednym zachowaniu.
- Zgoda obejmuje też [PR i scalenie](docs/factory-loop.md#od-zgody-do-scalonego-pr), także przy podwyższonym ryzyku. Scalenie niczego nie wdraża. Jeśli wolisz scalać samodzielnie, powiedz „bez scalania”. Gdy agent utknie, zostawia roboczy PR z powodem na górze.

[Praca w czacie](docs/factory-loop.md) · [Testy przed wdrożeniem w trybie high](docs/high-risk.md) · [Delegowanie](docs/reviewer.md) · [Wcześniejszy pilotaż](docs/pilot.md) · [Archiwalne demo z zapisanymi odpowiedziami](examples/order-discounts/REPORT.md) · [Publikacja](docs/publish.md)

## Co jest w starterze

Jeden proces API, dwa moduły i dwie role PostgreSQL. `POST /orders` waliduje żądanie, zapisuje zamówienie i czeka na wystawienie faktury. Moduły wywołują się bezpośrednio w Node.js, bez kolejki i workerów. Fastify jest zależnością wyłącznie warstwy HTTP.

W dostarczonym kodzie maksymalny rabat wynosi **50%**. Zmniejszenie go do 40% to propozycja pierwszego zadania. Przy 101 centach i rabacie 50% należność to 51 centów. Odpowiedź zwraca cenę po rabacie. To lokalny przykład dla zaufanego wywołującego.

[Kontrakt i ponowienia](docs/example.md) · [Migracje](docs/database.md) · [Przepływ wywołań](docs/flow.md) · [Graphify MCP](docs/graph-mcp.md) · [Procedury Addy’ego](docs/addy/README.md) · [Review i kontrola obliczeń](docs/review.md) · [Testy](docs/verification.md)

## Opcjonalne uruchomienie ręczne

Poniższe polecenia przydają się przy diagnostyce lub pracy poza czatem. Uruchom skrypt inicjalizacji przed edycją plików nowego projektu. Sprawdza zgodność plików z manifestem i tworzy w tym katalogu jeden lokalny commit początkowy. Jeżeli katalog projektu ma już własną historię Git, skrypt pomija ten krok. Nie zastępuj istniejących hooków własnego repozytorium.

```sh
node tools/delivery/setup.mjs
pnpm install --frozen-lockfile
pnpm hooks:install
pnpm card POST /orders
```

Jeśli chcesz sprawdzić endpoint ręcznie, uruchom `pnpm dev` i w drugim terminalu wyślij żądanie.

```sh
curl -i http://127.0.0.1:3000/orders \
  -H 'Content-Type: application/json' \
  --data '{"orderId":"demo-001","amountCents":12990}'
```

Oczekiwany wynik to HTTP 200 i następująca treść.

```json
{"orderId":"demo-001","amountCents":12990,"status":"invoiced"}
```

Powtórz żądanie. Ten sam identyfikator, cena wyjściowa i rabat dają tę samą odpowiedź. Zmień kwotę przy tym samym identyfikatorze, aby zobaczyć 409. Jeżeli port jest zajęty, użyj `PORT=3001 pnpm dev`. Serwer nasłuchuje na localhost. Ctrl+C zatrzymuje demo i usuwa tymczasową bazę, a pnpm może zgłosić przerwanie polecenia. Do jednorazowego wywołania tego samego handlera bez otwierania portu HTTP użyj `pnpm demo`.

Do własnej bazy zastosuj [role i migracje](docs/database.md), ustaw `ORDERS_DATABASE_URL` oraz `BILLING_DATABASE_URL`, następnie uruchom `pnpm build` i `pnpm start`. W tym wariancie baza jest zewnętrzna. Starter nie zapewnia uwierzytelnienia użytkowników i nie powinien być udostępniany publicznie bez dodatkowych zabezpieczeń.

## Co agent widzi przed edycją

`pnpm card POST /orders` łączy [oczekiwania klienta](docs/features/orders.place.md) ze śladem z TypeScript i miejscami testów. Karta powstaje na żądanie. Po zmianie kodu wygeneruj ją ponownie.

Wypróbuj w Codex lub Claude Code z włączonymi hookami. Nagłówek musi zaczynać wiadomość.

```text
[flow POST /orders]
Prześledź zapis od handlera do bazy. Co zostanie po awarii drugiego zapisu?
Potwierdź to testem na tymczasowej bazie. Nie zmieniaj kodu.
```

Hook dokłada [ślad wywołań](docs/flow.md). Cursor i agenci otrzymujący zwykłe polecenie mają w instrukcji uruchomienie `pnpm flow` i `pnpm flow POST /orders`. Gdy zadanie dotyczy jednej operacji, użyj np. `[feature orders place billing]` albo `pnpm brief orders place billing` i przeczytaj [procedurę wdrożenia](docs/factory.md). Zwykła rozmowa zależy od zastosowania instrukcji projektu przez model.

```mermaid
flowchart TD
    A["Fastify · POST /orders"] --> O["Orders.place → placeOrder"]
    O --> V["validateOrder"]
    O --> P["discountedAmount"]
    O --> S["1 · save"]
    S --> T["orders.orders"]
    O --> B["2 · Billing.issue → issueInvoice"]
    B --> W["validateInvoice"]
    B --> R["record"]
    R --> I["billing.invoices"]
```

**Zapisy mają osobne transakcje.** Awaria fakturowania po zapisie zamówienia zwraca 500. Po usunięciu przyczyny ponów ten sam identyfikator, cenę wyjściową i procent rabatu. Klient odpowiada za ponowienie. [Przykład i semantyka błędów](docs/example.md).

## Indeksowanie

Sprawdź dołączony indeks przez `pnpm graph:status`. Po zmianie [indeksowanych plików](docs/graphify.md#zakres-indeksowania-i-awarie) stan `stale` oznacza, że `brief` i `flow` pomijają wskazówki z grafu, a `impact` wymaga odświeżenia. Analiza TypeScript czyta bieżący kod. Do automatycznej przebudowy grafu, natywnych zapytań lub MCP zainstaluj [uv](https://docs.astral.sh/uv/getting-started/installation/) i uruchom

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
| `pnpm factory status <id>` | Bieżący etap i pierwszy brakujący krok w zadaniu |
| `pnpm factory:demo` | Archiwalny przykład rabatów w tymczasowym repozytorium. Osiem etapów, dziesięć symulowanych recenzji i dwie symulowane decyzje |
| `pnpm test:factory` | Kontrola kolejności etapów, zgodności wersji i obsługi odpowiedzi |
| `pnpm card POST /orders` | Oczekiwania klienta, bieżące źródła i testy |
| `pnpm routes:generate` | Tworzy statyczny rejestr na podstawie deklaracji tras |
| `pnpm check:routes` | Porównuje rejestr i kontrakt publiczny z działającym API |
| `pnpm check:cards` | Weryfikuje powiązania tras, scenariuszy i testów |
| `pnpm flow` | Trasy Fastify rozpoznane w projekcie |
| `pnpm flow POST /orders --json` | Pochodzenie wywołań, deklaracje typów, miejsce wstrzyknięcia i możliwe operacje SQL |
| `pnpm check:flow` | Sprawdza kontrakty publiczne oraz kolejność miejsc zapisu |
| `pnpm test:flow` | Testy analizy semantycznej, obu hooków i zmienionych wariantów kodu |
| `pnpm test:http` | Rzeczywiste HTTP, audyt PostgreSQL, błędy i kontrolowane uszkodzenia |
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
| `pnpm test:db` | Przepływ od zamówienia do faktury na PostgreSQL i kontrola uprawnień każdego loginu wobec każdego innego modułu |
| `pnpm check:survivors` | Odrzuca [ocalałe mutacje logiki](docs/verification.md#siła-testów) z raportu Strykera |
| `pnpm test:mutation --force` | Mutacje plików objętych konfiguracją, z pominięciem cache. Raport w `reports/mutation/mutation.html` |
| `pnpm verify` | `check`, `test:harness`, `test:db`, `test:http` oraz Stryker w trybie przyrostowym i `check:survivors` |

## Agenci i Git

1. Otwórz projekt w wybranym kliencie i zaakceptuj sprawdzone hooki repozytorium. W Codex i Claude Code sprawdź `/hooks`, w Cursor ustawienia Hooks. [Instrukcja aktywacji i diagnostyki](docs/hooks.md).
2. Agent dobiera [procedury](docs/skills.md) do zadania. Po zmianie źródeł w `.agents/skills/` uruchom `pnpm skills:sync` i zatwierdź również kopie Claude Code.
3. Hooki sprawdzają rozpoznawane edycje oraz koniec tury. Pre-commit uruchamia lint dla bieżących plików TypeScript wskazanych przez indeks. Na gałęzi funkcji sprawdza też gotowość do PR z [wyjątkiem dla scalenia main](docs/hooks.md#kiedy-i-co-działa). Pre-push uruchamia `pnpm check` dla wysyłanego commitu.

## Ochrona zmian na GitHubie

GitHub nie uruchamia plików z `backend/.github/workflows/` w repozytorium dystrybucji. [Workflow](.github/workflows/quality.yml) działa po umieszczeniu zawartości startera w katalogu głównym własnego repozytorium z włączonym GitHub Actions.

Zadanie `verify` wykonuje czystą instalację i testy na Ubuntu dla PR, kolejki scalania, push do `main` lub `master`, raz w tygodniu i na żądanie. Mutacje uruchamia bez pamięci podręcznej. Zadanie `factory` działa tylko dla PR i sprawdza commit autora narzędziami z gałęzi bazowej.

Tylko w trybie ręcznym oraz tygodniowym uruchamia się też osobne zadanie `graphify` z prawdziwym ekstraktorem i MCP. Testy obsługi grafu bez Pythona są częścią zwykłego `verify`.

Po utworzeniu repozytorium wygeneruj `.github/CODEOWNERS` poleceniem `pnpm run owners @org/team`, zastępując argument istniejącym zespołem albo użytkownikiem z prawem zapisu. Generator odmawia nadpisania pliku. Zatwierdź wynik. W GitHub Rulesets dla gałęzi domyślnej wymagaj PR, zatwierdzenia przez właściciela kodu i zielonych zadań `factory` i `verify`. PR zmieniający wyłącznie dokumentację przechodzi `factory` bez funkcji według [tej zasady](docs/factory-loop.md#zmiany-tylko-w-dokumentacji). Zablokuj pomijanie tych reguł dla kont agentów. Jeżeli wymagana jest akceptacja niezależna od autorów, wybierz innego właściciela z uprawnieniami do przeglądu.

Bez tych ustawień zmiany mogą ominąć lokalne hooki, a osoba mogąca zmienić sam workflow może go osłabić. Do repozytoriów o wyższych wymaganiach przenieś wymagany workflow do zaufanego repozytorium organizacji.
