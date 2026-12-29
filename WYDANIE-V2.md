# Fastify Agent Harness · historia wydań

Zacznij od [README.md](README.md). Tam jest opis dzisiejszego procesu, wyniki porównania i szybki start. Tutaj jest historia. Linki do plików, których już nie ma, prowadzą do ostatniej wersji, w której były.

## 2026-12-29: jedna krótka procedura zamiast maszyny stanów

- **Zostało:** jeden skill `factory`, jedna strona `SPEC.md`, dwóch recenzentów (`reviewer-shape`, `reviewer-behavior`), wszystkie kontrole kodu, bazy, HTTP i mutacji.
- **Doszło:** dwa niezależne projekty przed trudną zmianą, krok „zmniejszanie”, zakaz komentarzy w kodzie (`check:comments`, `QUALITY-005`), sprawdzanie zgodności kopii procesu dla Claude Code i Codex.
- **Zniknęło:** `pnpm factory` z biletami i plikami stanu, 13 osobnych procedur, `sol-reviewer`, `sol-arbiter`, `sol-simplifier`, hooki klientów i Git, `pnpm brief`, `pnpm impact`, Graphify z serwerem MCP, job `factory` w CI. W 26 próbach krótkiego procesu nikt ich nie potrzebował.
- **Skutek:** `backend/` ma około 10 300 linii zamiast 25 200.

## Zmiany po `2e9eef0`

- `d18bd6a` — **Drogowskaz i podzielona dokumentacja:** `AGENTS.md` kieruje wiadomości wprost do właściwego pliku bez powielania zasad, `CONSTRAINTS.md` oraz reguła i komenda Cursora zostały usunięte, a dokumentację rozdzielono na 5 krótkich stron po polsku w `backend/docs/` i 6 technicznych stron po angielsku w `backend/docs/agents/` (31% mniej słów czytanych przez agenta na zadanie).
- `a150882` — **Domknięcie dwóch luk w testach:** Stryker zawsze mierzy wszystkie mutacje od zera (bez cache'u przyrostowego), nowy pakiet dostaje testy jednostkowe od razu w `BUILD`, a `check:survivors` odrzuca z kodem `TEST-002` każdy pakiet bez testów jednostkowych jego reguł.
- `0389fd3` — **Jedna krótka procedura `factory`:** wszystkie reguły pętli w jednym pliku `.agents/skills/factory/SKILL.md`, usunięte zbędne skróty etapów (`idea`, `refine`, `spec`, `plan`, `build`, `review`, `ship`).
- `ce04fac` — **Reguła „jedno z kilku”:** przed napisaniem pierwszego dokumentu agent sprawdza, czy prośba o jeden obiekt nie powinna być jedną ogólną regułą dla istniejącej klasy obiektów.
- `da49bf8` — **`sol-simplifier`:** jednorazowy przegląd upraszczający przed `prove` w `BUILD`.
- `c04e622`, `8ce54ec`, `cb2e1b2` — **Jedna zgoda na `SPEC` i `sol-arbiter`:** pełna autonomia od akceptacji specyfikacji do scalenia PR (z zatrzymaniem na sprzeciwie człowieka), rozstrzyganie pętli recenzji po 2 odrzuceniach przez `sol-arbiter` (`now` / `later` → issue `edge-case` / `drop`).
- `6fec671`, `831cc9a`, `a4922df`, `5c3053f`, `7c47aad` — odporność API na zerwanie połączenia z bazą w trakcie żądania, raportowanie w zwykłym języku i odrzucanie błędnego kodowania, prowadzenie PR do gotowości, podział dużych zleceń na `Later PRs` przed `SPEC` oraz strona startowa na GitHubie.

## Wcześniejsze zmiany po wydaniu v2

- `662f947` i `1ba9052` pozwalają [zaktualizować bazę funkcji](https://github.com/tomkwa/fastify-agent-harness/blob/f3eaff46f2db111cc41aa86d65aa8750fe1b22c5/backend/docs/agents/verification.md#after-main-moved) i określają [wyjątek dla dokumentacji](https://github.com/tomkwa/fastify-agent-harness/blob/f3eaff46f2db111cc41aa86d65aa8750fe1b22c5/backend/docs/agents/verification.md#a-pull-request-without-a-feature). Hook Stop rozpoznaje zapisane porażki testów akceptacyjnych, także HTTP. Narzędzia korzystają ze wspólnego [rejestru modułów](backend/docs/agents/architecture.md#extend-the-project).
- `024b0ff` rozszerza [weryfikację](https://github.com/tomkwa/fastify-agent-harness/blob/f3eaff46f2db111cc41aa86d65aa8750fe1b22c5/backend/docs/agents/verification.md) o kontrolę mutacji, uprawnień, pominiętych testów HTTP i słabych asercji. Pre-push sprawdza wysyłany commit. W sesjach Claude Code z hookami zrealizowano trzy zadania od rozmowy do wysłania gałęzi.
- `2e9eef0` wprowadza [otwarte kwestie w SPEC](backend/docs/rozmowa.md#jedna-decyzja) i wymaga wyprowadzania oczekiwań testów z zatwierdzonych kryteriów. W dwóch kolejnych sesjach Claude Code przygotowano lokalne szkice PR. Testy wykryły każdą z ośmiu wprowadzonych usterek. Sesje obejmowały jeden model. W osobnym porównaniu 96 przebiegów nowa instrukcja `write-tests` dała taką samą wykrywalność błędów przy mniejszej liczbie testów. Nie wykazano poprawy jakości testów.

### Wyniki lokalne po czterech zmianach (`2e9eef0`, odświeżona migawka)

| Kontrola | Wynik |
| --- | --- |
| `pnpm verify` | 236/236 testów narzędzi, 26/26 pozycji HTTP, 7 scenariuszy wykonanych po jednym razie, 26 oczekiwanych odmów PostgreSQL. Żadna mutacja logiki nie przetrwała |
| `pnpm test:mutation --force` | 90 testów Vitest, 177/177 wykrytych mutacji w [wybranych plikach](backend/stryker.config.json) |
| `pnpm test:factory` | 51/51, wchodzą również do `verify` |
| `pnpm factory:demo` | 8 etapów, 10 symulowanych recenzji, dwie symulowane zgody, lokalny szkic PR |
| `pnpm test:graph:live` | 6/6. Odświeżona [migawka](https://github.com/tomkwa/fastify-agent-harness/blob/f3eaff46f2db111cc41aa86d65aa8750fe1b22c5/backend/docs/agents/flow.md#the-graph-is-optional) zawiera 125 węzłów i 243 krawędzie |

## Co zawierało pierwotne wydanie v2 (`9cf66f2`)

- Oba endpointy przyjmują ten sam dokładny zapis liczb całkowitych. Odrzucają ułamki, które po konwersji do JavaScript wyglądałyby jak liczby całkowite. Obsługują pojedynczy wiodący BOM.
- Orders i Billing odrzucają niepoprawne identyfikatory z niesparowanym surogatem lub NUL przed zapisem. Walidator liczb ma testy jednostkowe i wchodzi do analizy mutacyjnej.
- Pełny przebieg HTTP potwierdza wykonanie każdego scenariusza z kart, łącznie z położeniem deklaracji. Pominięcie lub TODO z pustym komunikatem nie zalicza testu. Nieudana ponowna próba `prove` unieważnia stary wynik.
- Factory zachowuje siedem etapów dla standard i osiem dla high. Obie ścieżki wymagają oddzielnych zgód w czacie na SPEC i PLAN. W high dochodzi niezależne review testów w CASES. Automatyczna delegacja wymaga klienta, który obsługuje subagentów.
- Domyślne high wymaga osobnego dowodu HTTP dla każdego zadania. Przykłady w instrukcjach dla Codex i Claude Code przechodzą parser planu. Wysokie ryzyko bez testu HTTP wymaga jawnego trybu legacy.
- Migawka Graphify 0.9.131 zawiera 125 węzłów i 243 krawędzie. Jej odczyt przez narzędzia TypeScript działa z paczki po instalacji zależności Node. Natywne zapytania i regeneracja wymagają [konfiguracji ekstraktora](https://github.com/tomkwa/fastify-agent-harness/blob/f3eaff46f2db111cc41aa86d65aa8750fe1b22c5/backend/docs/agents/flow.md#the-graph-is-optional). Znacznik ostatniego zapytania nie blokuje już rozpoczęcia zadania.

## Przykład na pierwszą rozmowę

[Specyfikacja](przyklad-v2/SPEC.md), [plan](przyklad-v2/PLAN.md) i [test QTE-05](przyklad-v2/QTE-05.txt) pokazują, jak ustalić dokładny kontrakt pola `savedCents` przed edycją. To oddzielne ćwiczenie. W działającym API podgląd zwraca wyłącznie `amountCents`. Dokumenty przykładu nie stanowią zgody użytkownika. Katalogi pilot i research zachowują materiały historyczne z wcześniejszego wydania.

## Archiwalne wyniki pierwotnego wydania v2

| Kontrola | Wynik |
| --- | --- |
| [Weryfikacja projektu](weryfikacja-v2/verify.txt) | 192/192 testów narzędzi, 26/26 pozycji HTTP, 26 oczekiwanych odmów PostgreSQL |
| Stryker bez raportu przyrostowego | 88 testów Vitest, 169 wykrytych mutacji ze 174, 97,13% |
| [Factory](weryfikacja-v2/factory.txt) | 42/42, w tym przypadki objęte już weryfikacją projektu |
| [Demo](weryfikacja-v2/demo.txt) | 8 etapów, 10 symulowanych recenzji, dwie symulowane zgody, lokalny szkic PR |
| [Graphify na żywo](weryfikacja-v2/graph.txt) | 6/6, w tym przejście od endpointu przez Orders i Billing do obu zapisów |
| [Działające API](weryfikacja-v2/smoke.txt) | 9/9 żądań TCP do serwera z tymczasowym PostgreSQL |

Polecenie `pnpm flow POST /orders` pokazuje [pełną ścieżkę TypeScript](weryfikacja-v2/flow.txt). Natywne zapytanie grafowe ma limit sześciu krawędzi, a ścieżka do faktury ma osiem. [Wynik wyszukiwania ścieżek skierowanych](weryfikacja-v2/graph-path.txt) potwierdza oba końce. To informacja o kodzie. Zapisy w bazie sprawdzają testy HTTP.

Żeby powtórzyć próbę TCP, w przygotowanym projekcie po instalacji zależności wskaż skrypt z katalogu dystrybucji. Dla ZIP-a z zachowanym układem katalogów wykonaj

```sh
pnpm build
node ../weryfikacja-v2/smoke.mjs
```

Weryfikacja lokalna korzystała z Node 24.24.0, pnpm 11.25.0 i wcześniej zainstalowanych zależności dla identycznego pnpm-lock.yaml. Próba świeżej instalacji offline zatrzymała się na braku metadanych rejestru. Przy pierwszej instalacji zapewnij dostęp do rejestru. Wydanie nie zawiera node_modules ani środowiska Python.

Pełne verify i demo uruchomiono po rozpakowaniu. Po ostatniej zmianie dotyczącej ignorowania znacznika Graphify, dokumentacji i manifestu ponowiono inicjalizację Git, instalację hooków, kompilację, [pnpm check](weryfikacja-v2/check.txt), próby HTTP oraz integrację Graphify. Uruchomienie nowego zadania high po zapytaniu grafowym potwierdziło tryb proof. Samo historyczne demo używa high legacy. Próby przy pierwotnym wydaniu v2 nie obejmowały rzeczywistych sesji edytorów, zdalnego CI ani publikacji PR.

Jeżeli aktualizujesz istniejącą instalację, sprawdź zamówienia oczekujące na fakturę. Stare żądanie z ułamkiem, który poprzednia wersja zaokrąglała, może teraz zwrócić 400. Ponowienie wymaga zgodności z utrwalonymi wartościami i zachowania ID. Przykładowe API nie uwierzytelnia klientów ani nie ustala prawa do rabatu.
