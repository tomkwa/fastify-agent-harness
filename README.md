# Fastify Agent Harness

**Backendowy harness inżynierski i starter modularnego monolitu (Fastify + TypeScript + PostgreSQL), który prowadzi agenta AI od zwykłej wiadomości w czacie do zweryfikowanego i scalonego PR — z twardymi bramkami zamiast samych promptów.**

Działa z **T3 Code**, **Claude Code**, **Codex** i **Cursor**. Nie wymaga slash-komend, zewnętrznego API do modelu, Dockera ani Pythona na start.

---

## Jak to się ma do `gstack`, `tstack` i `pstack`?

Paczki takie jak `gstack` (sprintowe role `/office-hours`, `/review`, `/qa`, `/gstack-ship`), `tstack` (szybka automatyzacja PR `/full-send`, `/full-stop`, `/council`) czy `pstack` (`/poteto-mode`, `/unslop`, `/tdd`, formalna weryfikacja) pokazały, że surowy agent kodujący potrzebuje ustrukturyzowanego workflow, skilli i pętli recenzji.

**Fastify Agent Harness** łączy te idee (w tym pętlę **SOL Loop**, dedykowany skill `anti-slop` i autonomiczną ścieżkę aż do scalenia PR) z **twardą, wykonywalną egzekucją w kodzie, bazie danych i CI**:

| Obszar | `gstack` / `tstack` / `pstack` | Fastify Agent Harness |
| --- | --- | --- |
| **Wejście i uruchamianie** | Jawne slash-komendy (`/office-hours`, `/full-send`, `/poteto-mode`, `/unslop`) | **Zwykły język w czacie** — krótki drogowskaz [`AGENTS.md`](backend/AGENTS.md) sam kieruje wiadomość do właściwej procedury (nawet gdy użytkownik prosi „zrób szybko bez procedury”) |
| **Stan procesu i bramki** | Głównie dyscyplina promptów, statecharty w Markdownie i podstawowe hooki bezpieczeństwa | **Maszyna stanów `pnpm factory`** (`.features/<id>/`), podpisane bilety recenzji, hooki blokujące edycję kodu przed zgodą oraz job CI uruchamiany z **zaufanej gałęzi bazowej** |
| **Autonomia i decyzje** | Sprint wieloetapowy (`gstack`) albo pełny automat bez stopu (`tstack /full-send`) | **Jedna zgoda na `SPEC`** — wszystkie wątpliwości i podział na `Later PRs` rozstrzygane przed kodem, potem pełna autonomia aż do scalenia PR (z jasnymi warunkami zatrzymania `blocked/<id>`) |
| **Recenzje i pętle poprawek** | Role recenzentów, wielomodelowe `council` / `sol-loop` | **3 niezależne role read-only**: `sol-reviewer` (tryb `full` i `delta`), `sol-arbiter` (rozstrzyga spory po 2 odrzuceniach: `now` / `later` → issue `edge-case` / `drop`) oraz `sol-simplifier` (raz na zmianę przed `prove`) |
| **Ochrona przed AI slopem** | Prompty (`/unslop`, `/review`) i TDD | **5 warstw twardych bramek**: `anti-slop` + `sol-simplifier` + `oxlint` z własnymi regułami `monolith/*` + `knip` + `jscpd` + **Stryker mutation testing od zera** (`TEST-001`, `TEST-002`) |
| **Architektura i baza danych** | Agnostyczne wobec stosu (uniwersalne paczki skilli) | **Wyspecjalizowany backend Fastify + TS + PostgreSQL**: rejestr modułów (`modules.json`), `check:policy` (`ARCH-001..014`), `dependency-cruiser`, statyczny tracer wywołań (`pnpm flow`), realna izolacja ról PostgreSQL (`SQLSTATE 42501`) i audytowane testy HTTP |

> W skrócie: `gstack`, `tstack` i `pstack` to świetne uniwersalne zestawy workflow do dowolnego repozytorium. **Fastify Agent Harness** to kompletny, zamknięty system produkcyjny dla backendu TypeScript/PostgreSQL, w którym zasady z promptów są dublowane przez deterministyczne kontrole lokalne i CI.

---

## Jak działa harness — przepływ pracy (Flow)

### 1. Drogowskaz (`AGENTS.md`) zamiast slash-komend

Agent czyta minimalny punkt wejścia [`backend/AGENTS.md`](backend/AGENTS.md) i na podstawie intencji wiadomości otwiera odpowiedni plik:

| Wiadomość użytkownika | Co robi harness |
| --- | --- |
| Pytanie, analiza, wycena („Jak działa naliczanie rabatu?”) | **Tryb read-only**: zero zmian w plikach, brak `git init`, używa `trace-request`, `trace-impact` i `ARCHITECTURE.md` |
| Prośba o zmianę, nową funkcję, migrację, bugfix, refaktor — **także mała, pilna lub „bez całej procedury”** | Uruchamia [`factory`](backend/.agents/skills/factory/SKILL.md) w tym samym czacie |
| „Akceptuję”, poprawka do specyfikacji, „Kontynuuj” | Wznawia aktywną gałąź `feature/<id>` albo startuje kolejną część z `## Later PRs` na `main` |
| Prośba o przegląd kodu | Uruchamia [`review-change`](backend/.agents/skills/review-change/SKILL.md) |
| Edycja wyłącznie tekstu w `README.md` lub `docs/*.md` (bezpośrednio w `docs/`) | Edytuje sam dokument bez pełnej pętli `factory` (karty scenariuszy w `docs/features/` zawsze wymagają `factory`) |
| Zgłoszenie czerwonej kontroli | Naprawia przyczynę wg komunikatu kontroli (`fix-architecture`, `write-tests`, a dla kodu produktu — `factory`) |

### 2. Pętla `factory` + SOL Loop (Standard vs High-Risk)

Każda zmiana produktu przechodzi przez maszynę stanów `pnpm factory run <id>`. Zanim agent napisze choć jedną linijkę kodu, zbiera kontekst (`pnpm flow`, `pnpm factory context`), sprawdza regułę **„jedno z kilku”** (czy zmiana jednego obiektu nie powinna być ogólną regułą dla istniejącej klasy obiektów) i rozstrzyga wszystkie wątpliwości z użytkownikiem **przed `SPEC`**.

```mermaid
flowchart TD
    U["Wiadomość użytkownika w czacie"] --> C["Analiza kodu i kontekstu<br/>trace-request · trace-impact · pnpm flow"]
    C --> I["IDEA.md<br/>cel, problem, wyłączenia"]
    I --> R["REFINE.md<br/>alternatywy + podział na Later PRs"]
    R --> S["SPEC.md<br/>kryteria AC + Open choices + Delivery"]
    S --> Y{{"1 zgoda użytkownika<br/>(„Akceptuję”)"}}

    Y -- "Poprawki / pytania" --> S
    Y -- "Akceptuję" --> P["PLAN.md<br/>zadania T1..Tn, właściciele, migracja, rollback"]

    P --> RK{"Poziom ryzyka?"}
    RK -- "Standard" --> BS["BUILD<br/>TDD (write-tests) + kod"]
    RK -- "High-Risk (high)" --> CA["CASES.md<br/>tylko testy + dowód RED na starym kodzie<br/>(testy zamrożone po APPROVE)"]
    CA --> BH["BUILD (plastry T1..Tn)<br/>kod po kolei + pnpm factory slice<br/>+ testy jednostkowe dla nowego pakietu"]

    BS --> SIMP["sol-simplifier (raz na feature)<br/>+ skill anti-slop + pnpm factory prove"]
    BH --> SIMP

    SIMP --> REV["REVIEW.md<br/>review-change na pełnym diffie"]
    REV --> PR["PR.md + pnpm factory check<br/>publish → CI (verify + factory)"]
    PR --> M["Scalenie do main<br/>(lub PR / lokalnie wg Delivery)<br/>+ automatyczny start Later PRs"]

    subgraph SOL["SOL Loop na każdym etapie"]
        direction LR
        SR["sol-reviewer<br/>(read-only, bilet + JSON)"] -- "2. odrzucenie" --> SA["sol-arbiter<br/>now / later (issue edge-case) / drop"]
    end
```

### 3. Ścieżka `standard` vs `high` (High-Risk)

Ryzyko nie zależy od liczby zmienionych linii, tylko od tego, **czego zmiana dotyka**. Ścieżka `pnpm factory new <id> high` jest obowiązkowa przy zmianach dotyczących pieniędzy, uprawnień, ponowień i idempotentności, częściowych zapisów, współbieżności, migracji, utraty danych, zmiany właściciela reguły lub publicznego kontraktu.

Co wymusza tryb `high` (szczegóły w [`docs/agents/high-risk.md`](backend/docs/agents/high-risk.md)):
1. **Tabela decyzyjna i pionowe plastry (`T1`, `T2`, ...)** w `PLAN.md` — każdy plaster ma własną linię `Proof Tn http | <dosłowny tytuł testu>` ze stałym ID scenariusza.
2. **Etap `CASES` przed kodem produkcyjnym** — agent dodaje wyłącznie testy, uruchamia `pnpm factory red <id>` na **starym kodzie** i musi udowodnić prawdziwy błąd asercji (błąd konfiguracji lub kompilacji jest odrzucany), przy jednoczesnym przejściu testu kontrolnego.
3. **Zamrożenie zatwierdzonych testów** — po `APPROVE` dla `CASES` testy HTTP i istniejących pakietów są zablokowane; ich zmiana cofa proces do ponownego `red` i recenzji `CASES`. Jedynym kontrolowanym wyjątkiem są testy jednostkowe dla **nowo tworzonego pakietu**, które powstają w `BUILD` razem z jego kodem (i są wymagane przez `TEST-002`).
4. **Dowód po każdym plastrze** — `pnpm factory slice <id> T1 http '<tytuł>'` potwierdza, że konkretny test przeszedł po realizacji plastra, zanim agent przejdzie do kolejnego.

### 4. Jedna zgoda, zasięg `Delivery`, `Later PRs` i zatrzymanie

Po Twoim „Akceptuję” agent nie zadaje kolejnych pytań i doprowadza zmianę do miejsca wskazanego w linijce `Delivery` na końcu `SPEC.md`:

| Ustalenie przed zgodą | Linijka w `SPEC.md` | Gdzie kończy agent |
| --- | --- | --- |
| domyślnie (nic nie dopisujesz) | `Delivery: merge OWNER/REPO` | Po zielonym CI i scaleniu PR do `main` |
| „bez scalania” | `Delivery: pull request OWNER/REPO` | Otwiera i doprowadza PR do zielonego CI, scalasz ręcznie |
| „tylko lokalnie” | `Delivery: local` | Zostawia zweryfikowaną zmianę na Twoim komputerze |
| „chcę zatwierdzać też plan i scalenie” | *(brak linijki)* | Pyta dodatkowo o `PLAN` i przed scaleniem |

- **Podział na kilka PR-ów (`## Later PRs`)**: gdy zlecenie składa się z niezależnych korzyści lub części czekającej na czynnik zewnętrzny, agent proponuje podział już w `REFINE.md`. Zatwierdzasz całość raz, a kolejne części startują automatycznie po scaleniu poprzedniej (lub po „Kontynuuj”).
- **Kontrolowane zatrzymanie (`blocked/<id>`)**: agent przerywa autonomię tylko w 5 zdefiniowanych przypadkach (niemożliwość spełnienia `SPEC`, brak sekretu/zasobu dostępnego tylko użytkownikowi, dotknięcie produkcji lub usunięcie danych, wyczerpanie rund / 3 nieudane naprawy kontroli, sprzeciw człowieka na PR). Wtedy kończy bezpieczną część, wypycha gałąź `blocked/<id>` jako **draft PR** z powodem na górze i raportuje opcje zamiast zgadywać.
- **Scalenie ≠ wdrożenie**: agent nigdy nie uruchamia migracji ani deploymentu na produkcji.

---

## Niezależni subagenci (role read-only)

Główny agent **nigdy nie recenzuje własnej pracy**. Każdy etap ocenia świeży subagent bez prawa zapisu (definicje w [`backend/.claude/agents/`](backend/.claude/agents/) i [`backend/.codex/agents/`](backend/.codex/agents/), a w T3 Code przez `delegate_task`):

| Rola | Kiedy działa | Co robi i jak zwraca wynik |
| --- | --- | --- |
| **`sol-reviewer`** | Każdy etap (`IDEA` → `PR`), w 1. rundzie tryb `full`, w kolejnych tryb `delta` | Weryfikuje etap przeciwko `SPEC`, źródłom i dowodom. Zwraca **dokładnie dwie linie**: niezmieniony bilet (`ticket`) i zwarty JSON (`APPROVE`/`CHANGES`, `P0`–`P3`, `blocker`/`should`/`nit`). Blokuje wyłącznie realistyczne usterki z konkretnym scenariuszem, nigdy styl ani wymyślone skrajności. |
| **`sol-arbiter`** | Automatycznie od **2. odrzucenia** tego samego etapu | Kończy pętle recenzji. Nie pisał ani kodu, ani recenzji. Dla każdej otwartej uwagi decyduje: **`now`** (napraw teraz), **`later`** (odłóż — trafia do `## Put off` w `PR.md`, a przy publikacji staje się GitHub Issue z etykietą `edge-case`) lub **`drop`** (odrzuć). |
| **`sol-simplifier`** | **Raz na zmianę** w `BUILD`, po zielonych testach, przed `prove` | Czyta pełny patch i zadaje jedno pytanie: *czy ten sam efekt można osiągnąć prościej?* Szuka zbędnych warstw, istniejących helperów, krótszego przepływu i martwego balastu — bez naruszania kontraktu, ról DB, transakcji i zatwierdzonych testów. |

---

## Skille (14 procedur)

Wszystkie skille mają jedno źródło prawdy w [`backend/.agents/skills/`](backend/.agents/skills/) (automatycznie synchronizowane do `.claude/skills/` poleceniem `pnpm skills:sync` i pilnowane w `pnpm check:skills`):

| Kategoria | Skill | Za co odpowiada |
| --- | --- | --- |
| **Koordynacja i przegląd** | [`factory`](backend/.agents/skills/factory/SKILL.md) | Główna pętla dostarczania zmiany: od rozmowy, przez `IDEA`/`REFINE`/`SPEC`/`PLAN`/`CASES`/`BUILD`/`REVIEW`/`PR`, po CI i scalenie |
| | [`review-change`](backend/.agents/skills/review-change/SKILL.md) | Przegląd diffu pod kątem poprawności, architektury, dostępu, luk w testach i prób osłabienia bramek |
| **Analiza (read-only)** | [`trace-request`](backend/.agents/skills/trace-request/SKILL.md) | Śledzenie realnej ścieżki żądania HTTP przez Fastify, porty modułów, adaptery i SQL (`pnpm flow`) |
| | [`trace-impact`](backend/.agents/skills/trace-impact/SKILL.md) | Wyszukiwanie wywołań symbolu, walidacji, testów i konsumentów przed zmianą lub refaktorem (`pnpm impact`) |
| **Budowa (`BUILD`)** | [`implement-feature`](backend/.agents/skills/implement-feature/SKILL.md) | Realizacja jednego zatwierdzonego zadania w `BUILD`: ustalenie właściciela, przykład lokalny, najpierw test |
| | [`create-module`](backend/.agents/skills/create-module/SKILL.md) | Rejestracja nowego modułu biznesowego (pakiet, rejestr `modules.json`, rola DB, migracje, eksporty, granice) |
| | [`add-use-case`](backend/.agents/skills/add-use-case/SKILL.md) | Dodanie nowej operacji w istniejącym module i przetestowanie jej publicznego zachowania |
| | [`module-integration`](backend/.agents/skills/module-integration/SKILL.md) | Łączenie modułów wyłącznie przez publiczne porty wstrzykiwane w `app.ts`, z testami awarii i ponowień |
| | [`database-access`](backend/.agents/skills/database-access/SKILL.md) | Zapytania i repozytoria Kysely z własną pulą i izolacją ról PostgreSQL |
| | [`add-migration`](backend/.agents/skills/add-migration/SKILL.md) | Numerowana migracja PostgreSQL (`BEGIN; SET LOCAL ROLE <module>_owner; ... COMMIT;`) z testem uprawnień i odmów |
| | [`refactor`](backend/.agents/skills/refactor/SKILL.md) | Restrukturyzacja istniejącego kodu bez zmiany publicznego zachowania ani warstw |
| **Jakość i granice** | [`write-tests`](backend/.agents/skills/write-tests/SKILL.md) | Testy zachowania w `CASES` (high-risk) i `BUILD` (standard) oraz zamykanie ocalałych mutacji |
| | [`anti-slop`](backend/.agents/skills/anti-slop/SKILL.md) | Usuwanie zbędnych fallbacków, duplikatów, martwych helperów, połykanych błędów, rzutowań i pustych abstrakcji |
| | [`fix-architecture`](backend/.agents/skills/fix-architecture/SKILL.md) | Diagnoza i naprawa naruszeń importów, eksportów, warstw, rejestracji tras i cykli u właściwego właściciela |

**Narzędzia kontekstowe wspierające skille:** `pnpm flow [METHOD /path]` (statyczne drzewo wywołań od endpointu do SQL bez `dist`), `pnpm card METHOD /path` (karta oczekiwanego zachowania), `pnpm brief <owner> <method> [dep]` (kompaktowy pakiet sygnatur i sąsiedniego przykładu przed kodowaniem), `pnpm impact <mod> <sym>` oraz opcjonalna integracja **Graphify** + lokalny serwer MCP (`pnpm graph:setup`, [`docs/agents/flow.md`](backend/docs/agents/flow.md)).

---

## Zabezpieczenia przed AI slopem (5 warstw obrony)

Typowe porażki agentów AI — pominięcie procesu, „naprawienie” testu przez poluzowanie asercji, `as unknown as`, `Number(x) || 0`, ciche `.catch(() => [])`, martwy kod, skopiowana logika między modułami, wyciek SQL przez cudzą tabelę albo testy, które nie sprawdzają logiki — są blokowane mechanicznie:

### Warstwa 1 · Hooki procesu i zaufana baza w CI
- **Hooki klienta** (Claude Code, Codex, Cursor — [`docs/hooki.md`](backend/docs/hooki.md)):
  - `UserPromptSubmit`: przypomina zasady przy wiadomości bez zapisywania treści.
  - `PreToolUse`: blokuje edycję kodu produktu, migracji i testów przed zgodą na `SPEC` oraz recenzją `PLAN` (i `CASES` dla `high`).
  - `PostToolUse` & `Stop`: automatycznie uruchamia kontrole (`pnpm check:agent`) i oddaje błędy agentowi do naprawy.
- **Hooki Git (`lefthook`)**: `pre-commit` lintuje staged TypeScript i pilnuje kompletności `.features/<id>`; `pre-push` uruchamia `pnpm check` na wysyłanym commicie.
- **Zaufana baza w GitHub Actions** ([`backend/.github/workflows/quality.yml`](backend/.github/workflows/quality.yml)): job `factory` sprawdza PR używając **kodu bramek z gałęzi bazowej (`main`)**, nie z PR-a. Pull request nie może więc sam sobie poluzować listy wyjątków dokumentacyjnych ani obejść brakujących dowodów.

### Warstwa 2 · Anty-slop, linter i wykrywanie martwego / skopiowanego kodu
- **`oxlint --deny-warnings`** (`@cloudflare/oxlint-config` + własny plugin [`tools/architecture/oxlint-plugin.mjs`](backend/tools/architecture/oxlint-plugin.mjs)):
  - `monolith/no-double-cast` (`TS-005`) — zakaz podwójnych rzutowań (`as unknown as`).
  - `monolith/no-number-or-zero` (`QUALITY-004`) — zakaz `Number(x) || 0` maskującego błędne kwoty.
  - `monolith/no-swallowed-rejections` (`QUALITY-003`) — zakaz połykania błędów w `.catch(() => ...)`.
  - Zakaz `any`, `!`, `no-floating-promises`, `no-unnecessary-condition`, pustych bloków, wyciszeń diagnostyk (`TS-004`) i poluzowania `tsconfig` (`HARNESS-001`).
  - **Twarde reguły dla testów Vitest**: zakaz słabych asercji (`toBeDefined`, `toBeTruthy`, `toBeFalsy`, `toMatchSnapshot`, `toMatchInlineSnapshot`), pominiętych/zakomentowanych testów i `todo`.
- **`knip` + `knip --production`** (`pnpm check:dead`): blokuje nieużywane pliki, martwe eksporty i zbędne zależności.
- **`jscpd`** (`pnpm check:duplicates`): blokuje duplikaty w kodzie produkcyjnym od **8 linii i 70 tokenów** (`threshold: 0`).
- **`sol-simplifier` + skill `anti-slop`**: wyłapują zbędne wrappery, puste abstrakcje i zbędne gałęzie, których sam linter nie zobaczy.

### Warstwa 3 · Twarda architektura modularnego monolitu
- Jeden rejestr modułów [`tools/architecture/modules.json`](backend/tools/architecture/modules.json) pilnowany potrójnie:
  1. `pnpm check:policy` ([`check.ts`](backend/tools/architecture/check.ts)) — reguły `ARCH-001`..`ARCH-014`, `DB-002`..`DB-003`: czysta domena bez I/O, zakaz względnych importów między pakietami, zakaz importu adaptera przez operację, zamknięta lista dozwolonych bibliotek, zakaz `process.env`/sieci poza `apps/api`.
  2. `pnpm check:graph` (`dependency-cruiser`) — weryfikacja grafu zależności i brak cykli.
  3. `pnpm check:types` — TypeScript project references i eksporty pakietów.
- **`pnpm check:routes` i `pnpm check:flow`**: pilnują zgodności zarejestrowanych tras Fastify z zatwierdzonym kontraktem (`tools/routes/public.json`) i kompletności statycznej ścieżki wywołań do bazy.

### Warstwa 4 · Prawdziwy PostgreSQL, izolacja ról i audyt HTTP
- Każdy moduł ma **własny schemat, właściciela bez logowania (`<module>_owner`), pulę i login aplikacji (`<module>_app`)** z prawami wyłącznie `SELECT` i `INSERT` we własnym schemacie (bez `UPDATE`, bez `DELETE`, bez dostępu do cudzych schematów).
- **`pnpm test:db`** uruchamia lokalnego, tymczasowego PostgreSQL (`embedded-postgres`), wykonuje migracje i aktywnie testuje niedozwolone operacje każdego loginu na każdej obcej tabeli — wymaga dokładnie **`SQLSTATE 42501`** oraz zerowych nadmiarowych uprawnień.
- **`pnpm test:http` i `pnpm check:cards`** uruchamiają serwer Fastify po TCP, egzekwują mapowanie 1:1 scenariuszy z kart [`docs/features/*.md`](backend/docs/features/orders.place.md) na dosłowne wywołania `await t.test(...)` (pominięty test lub `todo` oblewa przebieg), audytują faktyczne wiersze w bazie, a `price-owner.test.mjs` podmienia wyliczenie ceny w `orders`, by udowodnić brak drugiej, ukrytej kalkulacji.

### Warstwa 5 · Testy mutacyjne od zera i autotesty harnessu
- **`pnpm test:mutation`** (Stryker + Vitest) **zawsze mierzy wszystkie mutacje od zera** (bez zapamiętanego cache'u przyrostowego, który potrafił maskować regresje), z globalnym progiem **80%**.
- **`pnpm check:survivors`**:
  - `TEST-001` — oblewa przebieg przy **choć jednej** ocalałej mutacji logiki (ignoruje wyłącznie tekst komunikatu na początku `new Error`/`TypeError`/`RangeError`).
  - `TEST-002` — oblewa przebieg, jeśli jakikolwiek pakiet posiada reguły, których nie uruchamia żaden test jednostkowy.
- **`pnpm test:harness`** (257 testów narzędzi i bramek) udowadnia, że same kontrole naprawdę odrzucają zepsute warianty kodu, hooków, tras i PR-ów.

---

## Co jest w środku startera i szybki start

W folderze [`backend/`](backend/README.md) znajduje się działający przykład sklepu z dwoma modułami (**`orders`** i **`billing`**): podgląd ceny (`POST /orders/quote`), złożenie zamówienia z wystawieniem faktury (`POST /orders`), rabat do 50%, zaokrąglanie połówek centa w górę i rozdzielone transakcje (ponowienie identycznego żądania domyka brakującą fakturę).

> **Uwaga przed wdrożeniem produkcyjnym:** przykładowa domena jest dla zaufanego klienta serwerowego — nie uwierzytelnia użytkownika i przyjmuje cenę z żądania. Zanim udostępnisz ją klientom, poproś agenta o autoryzację i wycenę po stronie serwera ([`docs/pierwsze-uruchomienie.md`](backend/docs/pierwsze-uruchomienie.md#wypróbuj-przykład)).

### Wymagania
- Linux, macOS albo Windows z WSL (zwykły użytkownik, nie `root`).
- **Git**, **Node 24** (`>= 24.14`) i **pnpm 11.25.0** (internet przy pierwszej instalacji).
- **T3 Code**, **Claude Code** albo **Codex** z obsługą edycji plików, poleceń i subagentów.

### Wyodrębnienie startera do własnego projektu

Do własnego projektu weź sam folder `backend` poza innymi repozytoriami Git (z zachowaniem ukrytych plików):

```sh
mkdir ../my-project && git archive HEAD:backend | tar -x -C ../my-project
cd ../my-project
```

Następnie otwórz `../my-project` w T3 Code / Claude Code / Codex, przejrzyj i włącz [hooki projektu](backend/docs/hooki.md) i napisz pierwszą wiadomość — agent sam uruchomi `setup.mjs`, zainstaluje pakiety i przejdzie przez `factory`.

**Przykładowe zlecenie zmiany:**

> Dodaj do podglądu kwotę zaoszczędzoną na rabacie w polu `savedCents`. Dla 101 centów i 50% oczekuję `{"amountCents":51,"savedCents":50}`. Zostaw zakup bez zmian.

**Przykładowe pytanie (read-only, bez zmian w plikach):**

> Pokaż, gdzie podgląd i zakup wyliczają kwotę. Porównaj ścieżki dla 45 centów przy rabacie 30%. Co faktycznie zapisują?

### Najważniejsze polecenia (dla osoby technicznej)

```sh
node tools/delivery/setup.mjs   # jednorazowa inicjalizacja czystego startera
pnpm install --frozen-lockfile
pnpm hooks:install              # hooki Git (lefthook)
pnpm dev                        # serwer Fastify + tymczasowy PostgreSQL
pnpm check                      # szybkie kontrole: architektura, typy, flow, trasy, lint, knip, jscpd, testy jednostkowe
pnpm verify                     # pełna weryfikacja: check + test:harness + test:db + test:http + Stryker + check:survivors
pnpm flow POST /orders          # statyczne drzewo wywołań od endpointu do SQL
```

---

## Co jest w tym repozytorium

- [`backend/`](backend/README.md) — kompletny starter do skopiowania do własnego projektu:
  - Dla Ciebie (po polsku): [Pierwsze uruchomienie](backend/docs/pierwsze-uruchomienie.md) · [Jak rozmawiać z agentem](backend/docs/rozmowa.md) · [Publikacja na GitHubie](backend/docs/publikacja.md) · [Baza danych i wdrożenie](backend/docs/baza-danych.md) · [Zabezpieczenia i hooki](backend/docs/hooki.md)
  - Dla agentów i osób technicznych (po angielsku): [`AGENTS.md`](backend/AGENTS.md) · [`ARCHITECTURE.md`](backend/ARCHITECTURE.md) · [Operacje](backend/docs/agents/operations.md) · [Baza i migracje](backend/docs/agents/database.md) · [High-risk](backend/docs/agents/high-risk.md) · [Importy i kody błędów](backend/docs/agents/architecture.md) · [Flow i Graphify](backend/docs/agents/flow.md) · [Weryfikacja](backend/docs/agents/verification.md)
- [`WYDANIE-V2.md`](WYDANIE-V2.md) — historia zmian i wyniki weryfikacji (logi w `weryfikacja-v2/`).
- [`przyklad-v2/`](przyklad-v2/SPEC.md) — przykładowa [specyfikacja](przyklad-v2/SPEC.md), [plan](przyklad-v2/PLAN.md) i [test QTE-05](przyklad-v2/QTE-05.txt).
- [`pilot/`](pilot/README.md), [`research/`](research/README.md) i [`archiwum/`](archiwum/README.md) — wcześniejsze badania, próby i archiwum poprzednich wersji.
