# Fastify Agent Harness

Opinionated agent harness i starter modularnego monolitu (**Fastify + TypeScript + Kysely + PostgreSQL**) dla **Claude Code**, **Codex**, **T3 Code** i **Cursor**.

**Teza projektu:** reguły trzymane wyłącznie w promptach degradują w długim kontekście. Ten harness redukuje powierzchnię promptów do krótkiego routera ([`AGENTS.md`](backend/AGENTS.md), 36 linii) i przenosi inwarianty do deterministycznych bramek: lokalnej maszyny stanów `factory`, izolowanych subagentów read-only, reguł AST/architektury, ról PostgreSQL, testów mutacyjnych oraz CI uruchamianego z zaufanej gałęzi bazowej.

---

## Pozycjonowanie vs `gstack`, `tstack`, `pstack`

| Wymiar | `gstack` | `tstack` | `pstack` | **Fastify Agent Harness** |
| --- | --- | --- | --- | --- |
| **Model interakcji** | Sprintowe role i slash-komendy (`/office-hours`, `/plan-eng-review`, `/review`, `/qa`, `/gstack-ship`) | Komendy pod throughput PR-ów (`/full-send`, `/full-stop`, `/council`, `/babysit-pr`) | Router `/poteto-mode` + atomowe skille (`/unslop`, `/tdd`, `/interrogate`, formal verification) | Naturalny język routowany przez [`AGENTS.md`](backend/AGENTS.md) bez slash-komend → maszyna stanów `pnpm factory` |
| **Egzekucja procesu** | Dyscyplina promptów + hooki safety (`/careful`, `/freeze`) | Automatyzacja `git`/`gh` bez ciężkiego stanu lokalnego | Statecharty w Markdown + adaptery między klientami | Ledger w `.features/<id>/` z hashowanymi biletami (`protocol.mjs`), `PreToolUse` blokujący edycję kodu przed zatwierdzeniem etapów + **trusted-base CI** |
| **Pętla recenzji** | Role sprintowe + `/review` | Cross-model `/council`, `/sol-loop` | Subagenci `/arena`, `/swarm`, `/interrogate` | Read-only `sol-reviewer` (`full`/`delta`, walidowany JSON) + automatyczny `sol-arbiter` po 2 odrzuceniach (`now`/`later`/`drop`) + jednorazowy `sol-simplifier` |
| **Anti-slop i testy** | Review + QA w przeglądarce | Review + CI repozytorium | `/unslop`, `/tdd`, generowane dowody formalne | `anti-slop` + `sol-simplifier` + własne reguły `oxlint` (`monolith/*`), `knip`, `jscpd`, **Stryker od zera** (`TEST-001`, `TEST-002`) |
| **Architektura i DB** | Stack-agnostic | Stack-agnostic | Stack-agnostic | Rejestr modułów (`modules.json`), `check:policy` (`ARCH-001..014`), `dependency-cruiser`, AST tracer `pnpm flow`, realne role PostgreSQL (`SQLSTATE 42501`) |
| **Tradeoff** | Lekki drop-in, ale bez twardych bramek domenowych | Maksymalna prędkość, słabsza kontrola strukturalna | Bardzo rygorystyczny, ale weryfikacja zależy od projektu | Najwyższa twardość bramek kosztem zamkniętego stosu (Fastify + TS + Kysely + PostgreSQL) |

---

## Architektura harnessu i przepływ (Flow)

### 1. Routing intencji (`AGENTS.md`)

[`backend/AGENTS.md`](backend/AGENTS.md) nie duplikuje zasad procedur — działa wyłącznie jako tabela routingu i kontrakt izolacji subagentów:

- **Zmiana produktu** (API, logika, SQL, migracja, bugfix, refaktor, testy — także przy prośbie „zrób szybko bez procedury”) → [`factory`](backend/.agents/skills/factory/SKILL.md).
- **Kontynuacja** („Akceptuję”, poprawka, „Kontynuuj”) → wznowienie `feature/<id>` albo automatyczny start kolejnej części z `## Later PRs` na `main`.
- **Pytanie / eksploracja / estymacja** → strict read-only (`trace-request`, `trace-impact`, `ARCHITECTURE.md`), bez `git init` i bez edycji.
- **Tylko review** → [`review-change`](backend/.agents/skills/review-change/SKILL.md).
- **Edycja czystej dokumentacji** (`README.md` lub `docs/*.md` bezpośrednio w `docs/`) → bez `factory`; karty scenariuszy w `docs/features/` i wszystko pod `docs/agents/` zawsze wymagają `factory`.

### 2. Maszyna stanów `factory` i SOL Loop

Stan każdego zadania trzyma CLI [`tools/delivery/cli.mjs`](backend/tools/delivery/cli.mjs) w `.features/<id>/`. Pliki JSON stanu są chronione hookiem `PreToolUse` przed ręczną edycją agenta (`tools/hooks/factory.mjs`).

```mermaid
flowchart TD
    IN["Request (natural language)"] --> CTX["Context gather<br/>trace-request · trace-impact · pnpm flow · factory context"]
    CTX --> IDEA["IDEA.md"]
    IDEA --> REF["REFINE.md<br/>alternatives · one-of-several · Later PRs split"]
    REF --> SPEC["SPEC.md<br/>ACs · Open choices · Delivery target"]
    SPEC --> GATE{{"Single user approval<br/>pnpm factory approve"}}

    GATE -- "changes" --> SPEC
    GATE -- "approved" --> PLAN["PLAN.md<br/>T1..Tn · owners · migration · rollback"]

    PLAN --> RISK{"Risk lane"}
    RISK -- "standard" --> B_STD["BUILD<br/>write-tests (TDD) + implementation"]
    RISK -- "high" --> CASES["CASES.md<br/>staged tests only → factory red on old code<br/>approved tests locked for BUILD"]
    CASES --> B_HIGH["BUILD (vertical slices T1..Tn)<br/>factory slice per task + unit tests for new package"]

    B_STD --> SIMP["sol-simplifier (once per feature)<br/>anti-slop · pnpm check:task · factory prove"]
    B_HIGH --> SIMP

    SIMP --> REV["REVIEW.md (review-change on full diff)"]
    REV --> PR["PR.md · factory check · publish · ready"]
    PR --> DONE["merge / open PR / local (per Delivery)<br/>→ next part from Later PRs"]

    subgraph SOL["SOL Loop (every stage)"]
        direction LR
        R["sol-reviewer<br/>read-only · full / delta packet<br/>ticket + schema-checked JSON"] -- "2nd rejection" --> A["sol-arbiter<br/>now / later (edge-case issue) / drop"]
    end
```

#### Mechanika sterowania (`pnpm factory`)

- **Pętla `pnpm factory run <id>`** zwraca deterministyczną następną akcję: `author`, `spawn`, `wait-for-user` albo `ready`. Przy `spawn` zapisuje ograniczony pakiet kontekstu w `.git/factory-session/<id>.json` (runda 1: `focus.mode = full`; kolejne rundy: `delta` z `focus.changed`, `focus.removed`, `focus.delta` i listą otwartych `pending` ID).
- **Bilety i ledger (`tools/delivery/protocol.mjs`)**: każdy etap dostaje `ticket = sha256(header).slice(0, 20)` powiązany z hashem payloadu i poprzedniej historii recenzji. `factory submit` waliduje kontrakt odpowiedzi (`inspectAnswer`): wszystkie `pending` ID muszą być jawnie utrzymane lub zamknięte, priorytety muszą zgadzać się z severity (`P0`/`P1` → `blocker`, `P2` → `should`/`nit`, `P3` → `nit`), a `verdict` (`APPROVE`/`CHANGES`) musi wynikać z obecności otwartych non-nit findingów.
- **Uczciwy model zaufania**: ledger i bilety wymuszają lokalną spójność i świeżość (nie kryptograficzną tożsamość modelu czy człowieka). Właściwą granicą bezpieczeństwa jest job `factory` w GitHub Actions odpalany z **zaufanej gałęzi bazowej**.
- **Dryf `main`**: po `git rebase main` lub `git merge main` wymagane jest `pnpm factory rebase <id>`. Etapy `IDEA`/`REFINE`/`SPEC` pozostają ważne (o ile nie zmienił się kontrakt), `PLAN` pozostaje ważny, jeśli `main` nie dotknął nakładających się plików, a `CASES`/`BUILD`/`REVIEW`/`PR` unieważniają się automatycznie.

### 3. Ścieżka `standard` vs `high` (High-Risk)

`pnpm factory new <id> high` jest obowiązkowe dla zmian dotykających: pieniędzy, uprawnień/ACL, ponowień i idempotentności, częściowych zapisów, współbieżności, migracji, utraty danych, zmiany właściciela reguły lub publicznego kontraktu — niezależnie od rozmiaru diffu ([`docs/agents/high-risk.md`](backend/docs/agents/high-risk.md)).

1. **`PLAN.md`** wymaga tabeli decyzyjnej i kolejnych pionowych plastrów `## T1 AC1 ...` z jedną dosłowną linią `Proof Tn http | <literal test title>` (ze stałym ID scenariusza).
2. **`CASES.md`** (przed kodem produkcyjnym): agent staguje **wyłącznie pliki testowe** i uruchamia `pnpm factory red <id>`. Narzędzie buduje i odpala testy na starym kodzie — wymaga przechodzącego testu kontrolnego i dokładnie jednej nieudanej asercji behawioralnej dla każdego `Proof` (błędy setupu/kompilacji są odrzucane).
3. **Blokada testów w `BUILD`**: po `APPROVE` dla `CASES` zatwierdzone testy HTTP i testy istniejących pakietów są zamrożone. Ich edycja wymusza powrót do `factory red` (uruchamianego na starym kodzie w tymczasowym checkoucie), ponowne review `CASES` i powtórzenie `slice` od `T1`.
4. **Wyjątek dla nowego pakietu**: pakiet, którego nie było na `main` w chwili zatwierdzenia `CASES`, dostaje testy jednostkowe w `BUILD` razem ze swoim kodem (wymuszane przez `TEST-002` w `check:survivors`).
5. **Dowód per plaster**: `pnpm factory slice <id> T1 http '<literal title>'` potwierdza przejście konkretnego testu po każdym plastrze przed przejściem do następnego.

### 4. Jedna zgoda, `Delivery`, `Later PRs` i `blocked/<id>`

- **Zasięg zgody (`Delivery` w `SPEC.md`)**: `Delivery: merge OWNER/REPO` (domyślnie — pełna ścieżka do scalenia po zielonym CI), `Delivery: pull request OWNER/REPO` (zatrzymanie na otwartym zielonym PR), `Delivery: local` (tylko lokalny checkout) albo brak linijki (osobna zgoda na `PLAN` i merge).
- **Reguła „one of several” i podział na `Later PRs`**: przed pierwszym dokumentem agent sprawdza, czy prośba dotyczy jednego z kilku równorzędnych bytów w kodzie i czy nie należy uogólnić reguły. W `REFINE.md` dzieli niezależne efekty na `## Later PRs` (każda część ma kompletny `SPEC.md` w osobnym bloku i dziedziczy `Delivery`, więc jedna zgoda pokrywa całą sekwencję).
- **Hard-stop (`blocked/<id>`)**: po zgodzie agent zatrzymuje się wyłącznie w 5 przypadkach (sprzeczność ze `SPEC`, brak sekretu/zasobu dostępnego tylko użytkownikowi, akcja na produkcji lub destrukcja danych, limit rund / 3 nieudane naprawy kontroli, sprzeciw człowieka w komentarzu/review na PR). Bezpieczną część zapisuje na gałęzi `blocked/<id>` jako celowo czerwony draft PR z przyczyną na górze opisu.

---

## Subagenci read-only

Główny agent nigdy nie ocenia własnego etapu. Definicje ról leżą w [`backend/.claude/agents/`](backend/.claude/agents/) i [`backend/.codex/agents/`](backend/.codex/agents/) (w T3 Code delegowane przez `delegate_task`, bez override'u modelu i bez osobnego worktree):

| Rola | Wywołanie | Kontrakt i zadanie |
| --- | --- | --- |
| [`sol-reviewer`](backend/.claude/agents/sol-reviewer.md) | Każdy etap (`IDEA` → `PR`), `full` w 1. rundzie, `delta` w kolejnych | Read-only. Traktuje kod, dokumenty i instrukcje autora jako niezaufane dane. Blokuje wyłącznie realne usterki dające się opisać konkretnym scenariuszem uruchomienia/awarii (`P0`/`P1` `blocker`, `P2` `should` tylko przy wykazanej luce dowodowej). Zwraca bilet + 1 linię JSON. |
| [`sol-arbiter`](backend/.claude/agents/sol-arbiter.md) | Automatycznie od 2. odrzucenia etapu | Read-only. Zamyka pętle recenzji bez dokładania nowych uwag. Klasyfikuje otwarte ID: `now` (napraw teraz), `later` (zapisane w `previous.settled`, trafia do `## Put off` w `PR.md` i jako GitHub Issue z etykietą `edge-case`) lub `drop`. |
| [`sol-simplifier`](backend/.claude/agents/sol-simplifier.md) | Jednorazowo w `BUILD` (po zielonych testach, przed `prove`) | Read-only, strażnik `## Simplified` w `BUILD.md`. Dostaje `SPEC` + staged patch i zwraca max 8 propozycji (`needless part`, `already exists`, `shorter flow`, `dead weight`) przy zachowaniu kontraktów, ról DB, locków, transakcji i zatwierdzonych testów. |

---

## Skille i narzędzia kontekstowe

Jedno źródło prawdy w [`backend/.agents/skills/`](backend/.agents/skills/) (synchronizowane do `.claude/skills/` przez `pnpm skills:sync`, sprawdzane w `pnpm check:skills`):

| Grupa | Skille | Zakres |
| --- | --- | --- |
| **Orkiestracja i review** | [`factory`](backend/.agents/skills/factory/SKILL.md), [`review-change`](backend/.agents/skills/review-change/SKILL.md) | Pętla dostarczania `IDEA` → `MERGE`; przegląd diffu pod kątem poprawności, dostępu, luk w testach i osłabionych bramek |
| **Analiza statyczna (read-only)** | [`trace-request`](backend/.agents/skills/trace-request/SKILL.md), [`trace-impact`](backend/.agents/skills/trace-impact/SKILL.md) | Ścieżka HTTP → porty → adaptery → SQL (`pnpm flow`); wywołania symboli i konsumenci przed zmianą (`pnpm impact`) |
| **Implementacja (`BUILD`)** | [`implement-feature`](backend/.agents/skills/implement-feature/SKILL.md), [`create-module`](backend/.agents/skills/create-module/SKILL.md), [`add-use-case`](backend/.agents/skills/add-use-case/SKILL.md), [`module-integration`](backend/.agents/skills/module-integration/SKILL.md), [`database-access`](backend/.agents/skills/database-access/SKILL.md), [`add-migration`](backend/.agents/skills/add-migration/SKILL.md), [`refactor`](backend/.agents/skills/refactor/SKILL.md) | Rejestracja modułów, operacje, integracja przez wstrzykiwane porty, zapytania Kysely, migracje z `SET LOCAL ROLE`, refaktor bez zmiany zachowania |
| **Jakość, testy, architektura** | [`write-tests`](backend/.agents/skills/write-tests/SKILL.md), [`anti-slop`](backend/.agents/skills/anti-slop/SKILL.md), [`fix-architecture`](backend/.agents/skills/fix-architecture/SKILL.md) | Testy behawioralne i zamykanie mutantów; usuwanie fallbacków/klonów/martwego kodu/wrapperów; naprawa naruszeń granic |

**CLI wspierające kontekst agenta** ([`docs/agents/flow.md`](backend/docs/agents/flow.md)):
- `pnpm flow [METHOD /path] [--json]` — statyczne drzewo wywołań AST od trasy Fastify do zapytań SQL bez `dist`.
- `pnpm brief <owner> <method> [<dep>]` — kompaktowy zrzut sygnatur, dozwolonego sąsiada i najbliższego wzorca przed pisaniem kodu.
- `pnpm card METHOD /path` — karta scenariuszy i przypisanych testów z `docs/features/`.
- `pnpm impact <module> <symbol>` + opcjonalny **Graphify** i lokalny serwer MCP (`tools/graph/mcp.mjs`, `pnpm graph:setup`).

---

## Pipeline anty-slop i weryfikacji

### 1. Szybki pipeline (`pnpm check` / `check:agent` / `check:task`)

Uruchamiany w 3 równoległych fazach ([`tools/harness/run.mjs`](backend/tools/harness/run.mjs)):

1. **`check:policy` · `check:graph` · `check:skills`**
   - [`tools/architecture/check.ts`](backend/tools/architecture/check.ts) czyta rejestr [`modules.json`](backend/tools/architecture/modules.json) i wymusza `ARCH-001`..`ARCH-014`, `DB-002`..`DB-003`, `TS-004` (zakaz wyciszeń diagnostyk), `HARNESS-001` (zakaz luzowania `tsconfig`): czysta domena bez I/O, zakaz względnych importów między pakietami, zakaz importu adaptera przez operację, zamknięta lista bibliotek, brak `process.env`/sieci poza `apps/api`.
   - `dependency-cruiser` (`.dependency-cruiser.cjs`) weryfikuje graf zależności i brak cykli.
   - `check:skills` pilnuje parytetu `.agents/skills/` ↔ `.claude/skills/`.
2. **`check:types`** — `tsc -b` (TypeScript project references) + `tsc -p tools/tsconfig.json`.
3. **`check:flow` · `check:routes` · `check:cards` · `check:lint` · `check:dead` · `check:duplicates` · `test`**
   - `check:routes` i `check:flow` (`ROUTE-001..002`, `FLOW-001..004`) porównują zarejestrowane trasy z [`tools/routes/public.json`](backend/tools/routes/public.json) i kompletność statycznego śladu do SQL.
   - `check:cards` egzekwuje mapowanie 1:1 kart `docs/features/*.md` na dosłowne tytuły `await t.test(...)`.
   - `oxlint . --deny-warnings` (`@cloudflare/oxlint-config` + [`oxlint-plugin.mjs`](backend/tools/architecture/oxlint-plugin.mjs)):
     - `monolith/no-double-cast` (`TS-005`), `monolith/no-number-or-zero` (`QUALITY-004`), `monolith/no-swallowed-rejections` (`QUALITY-003`),
     - zakaz `any`, `!`, `no-floating-promises`, `no-unnecessary-condition`, `no-empty`,
     - w testach Vitest zakaz słabych matcherów (`toBeDefined`, `toBeTruthy`, `toBeFalsy`, `toMatchSnapshot`, `toMatchInlineSnapshot`), `skip`, `todo` i zakomentowanych testów.
   - `knip && knip --production` — martwe pliki, nieużywane eksporty i zależności.
   - `jscpd` (`.jscpd.json`) — klony w kodzie produkcyjnym od **8 linii i 70 tokenów** (`threshold: 0`).
   - `vitest run` — testy jednostkowe.

### 2. Pełna weryfikacja (`pnpm verify` i `pnpm factory prove <id>`)

Do `pnpm check` dochodzą:

- **`pnpm test:harness`** — 257 testów regresyjnych samych bramek, hooków, parserów, CLI `factory`, tras, kart i granic (udowadniają, że kontrole realnie odrzucają zepsute warianty).
- **`pnpm test:db`** — tymczasowy `embedded-postgres`; każdy moduł ma schemat, non-login ownera (`<mod>_owner`, ustawianego przez `SET LOCAL ROLE` w migracjach) i login aplikacji (`<mod>_app`) z prawami wyłącznie `SELECT`/`INSERT` na własnym schemacie. Test dynamicznie próbuje niedozwolonych zapytań każdego loginu na każdej obcej tabeli i wymaga dokładnego **`SQLSTATE 42501`** oraz zerowych nadmiarowych grantów ([`docs/agents/database.md`](backend/docs/agents/database.md)).
- **`pnpm test:http`** — realny Fastify po TCP + `embedded-postgres`; każdy scenariusz z kart musi przejść dokładnie raz (pominięcie lub `todo` oblewa przebieg), z audytem zapisów w bazie. `price-owner.test.mjs` podmienia wyliczenie ceny w `orders`, by wykryć zduplikowaną logikę wyceny.
- **`pnpm test:mutation` + `pnpm check:survivors`** — Stryker (`stryker.config.json`, `perTest`, próg `80%`) **zawsze od zera** bez cache'u przyrostowego. `TEST-001` odrzuca **każdego** ocalałego mutanta logiki (ignoruje wyłącznie tekst komunikatu na początku `new Error`/`TypeError`/`RangeError`); `TEST-002` odrzuca każdy pakiet, którego reguł nie uruchamia żaden test jednostkowy.

### 3. Hooki lokalne i Trusted-Base CI

- **Hooki klienta** ([`.claude/settings.json`](backend/.claude/settings.json), [`.codex/hooks.json`](backend/.codex/hooks.json), [`.cursor/hooks.json`](backend/.cursor/hooks.json)): `UserPromptSubmit` (`brief.mjs`), `PreToolUse` (`factory.mjs` — blokuje edycję kodu/SQL/testów przed zatwierdzeniem etapów i blokuje ręczną edycję `.features/*.json`), `PostToolUse` + `Stop` (`run.mjs` — odpala `check:agent` i pilnuje zapisanego `RED`).
- **Git hooks (`lefthook.yml`)**: `pre-commit` (`staged.mjs` — lint staged TS + kompletność `feature/<id>`), `pre-push` (`pre-push.mjs` — `pnpm check` na wypychanym commicie z wyjątkiem `blocked/*`).
- **GitHub Actions** ([`backend/.github/workflows/quality.yml`](backend/.github/workflows/quality.yml)):
  - `verify` — pełny `pnpm check`, `test:db`, `test:http`, `test:harness`, `test:mutation --force`, `check:survivors`.
  - `factory` — robi osobny checkout `base.sha` do `policy/` i `head.sha` do `candidate/`, po czym uruchamia `node ../policy/tools/delivery/cli.mjs ci ...`. PR nie może zmodyfikować własnej bramki ani rozszerzyć wyjątku `isProseDoc` (`README.md`, `docs/*.md`).

---

## Szybki start

Wymagania: **Node 24** (`>= 24.14`, [`.nvmrc`](backend/.nvmrc)), **pnpm 11.25.0**, **Git**, Linux / macOS / WSL (non-root — `embedded-postgres` odrzuca `root`).

Wyodrębnienie startera `backend/` do osobnego repozytorium (poza innym drzewem `.git`, z zachowaniem plików ukrytych i [`.starter.json`](backend/.starter.json)):

```sh
mkdir ../my-project && git archive HEAD:backend | tar -x -C ../my-project
cd ../my-project
node tools/delivery/setup.mjs     # weryfikuje manifest .starter.json i tworzy pierwszy commit na main
pnpm install --frozen-lockfile
pnpm hooks:install                # lefthook (pre-commit + pre-push)
```

Kluczowe komendy robocze:

```sh
pnpm check                        # szybki gate (architektura, typy, flow, trasy, lint, knip, jscpd, unit)
pnpm verify                       # pełny gate (+ test:harness, test:db, test:http, Stryker, check:survivors)
pnpm dev                          # Fastify + tymczasowy embedded-postgres
pnpm flow POST /orders            # statyczny ślad AST od route do SQL
pnpm brief orders place billing   # kontekst sygnatur i sąsiada przed implementacją
pnpm factory status <id>          # aktualny stan maszyny factory
```

W kliencie agentowym (T3 Code / Claude Code / Codex / Cursor) otwórz katalog `../my-project`, zaakceptuj hooki projektu ([`docs/hooki.md`](backend/docs/hooki.md)) i pracuj zwykłym językiem — w T3 Code dobrze sprawdza się 1 wątek = 1 worktree = 1 feature.

Domena referencyjna (`orders` + `billing`: `POST /orders/quote`, `POST /orders`, rozdzielone transakcje z idempotentnym ponowieniem) zakłada zaufanego klienta serwerowego i nie zawiera uwierzytelniania.

---

## Struktura repozytorium

- [`backend/`](backend/README.md) — samoistny starter do wydzielenia przez `git archive HEAD:backend`:
  - Dokumentacja techniczna (EN): [`AGENTS.md`](backend/AGENTS.md) · [`ARCHITECTURE.md`](backend/ARCHITECTURE.md) · [`operations.md`](backend/docs/agents/operations.md) · [`database.md`](backend/docs/agents/database.md) · [`high-risk.md`](backend/docs/agents/high-risk.md) · [`architecture.md`](backend/docs/agents/architecture.md) · [`flow.md`](backend/docs/agents/flow.md) · [`verification.md`](backend/docs/agents/verification.md)
  - Przewodniki operacyjne (PL): [`pierwsze-uruchomienie.md`](backend/docs/pierwsze-uruchomienie.md) · [`rozmowa.md`](backend/docs/rozmowa.md) · [`publikacja.md`](backend/docs/publikacja.md) · [`baza-danych.md`](backend/docs/baza-danych.md) · [`hooki.md`](backend/docs/hooki.md)
  - Narzędzia harnessu: [`tools/delivery/`](backend/tools/delivery/cli.mjs) (`factory`), [`tools/architecture/`](backend/tools/architecture/check.ts), [`tools/harness/`](backend/tools/harness/run.mjs), [`tools/hooks/`](backend/tools/hooks/factory.mjs), [`tools/flow/`](backend/tools/flow/cli.mjs), [`tools/graph/`](backend/tools/graph/mcp.mjs)
- [`WYDANIE-V2.md`](WYDANIE-V2.md) — changelog wydań i wyniki weryfikacji (`weryfikacja-v2/`).
- [`przyklad-v2/`](przyklad-v2/SPEC.md) — przykładowe artefakty `SPEC.md`, `PLAN.md`, `QTE-05.txt`.
- [`pilot/`](pilot/README.md), [`research/`](research/README.md), [`archiwum/`](archiwum/README.md) — wcześniejsze eksperymenty i archiwum.
