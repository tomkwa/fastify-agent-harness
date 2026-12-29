# Fastify Agent Harness

Starter modularnego monolitu (**Fastify, TypeScript, Kysely, PostgreSQL**) z procesem pracy dla agentów **Claude Code**, **Codex**, **T3 Code** i **Cursor**. Piszesz, co ma się zmienić, odpowiadasz na jedną wiadomość z pytaniami, a agent kończy na scalonym PR.

**Teza:** o jakości decydują trzy rzeczy. Twarde kontrole w kodzie, a nie w promptach. Jedna krótka procedura zamiast maszyny stanów. Świeży recenzent, który liczy powtórzenia, zanim ktokolwiek szuka błędów.

## Jak to działa

[`AGENTS.md`](backend/AGENTS.md) rozpoznaje, czy chodzi o zmianę, pytanie czy sam tekst. Każda zmiana produktu idzie przez jeden skill, [`factory`](backend/.agents/skills/factory/SKILL.md).

```mermaid
flowchart TD
    A["Prośba zwykłym językiem"] --> B["Przejście na sucho<br/>awaria po każdym zapisie · wyścigi · stare dane · starsza wersja obok"]
    B --> C{{"Jedna wiadomość: pytania z zaleceniami<br/>„tak” przyjmuje wszystkie"}}
    C --> D["SPEC.md, najwyżej jedna strona"]
    D --> E{"Zwykła zmiana?"}
    E -- "tak" --> F["Projekt w 5 linijkach"]
    E -- "nie" --> G["Dwa niezależne projekty<br/>najmniej części · najłatwiejsza następna zmiana"]
    F --> H["Budowa: najpierw test, który nie przechodzi"]
    G --> H
    H --> I["Zmniejszanie<br/>reviewer-shape liczy powtórzenia, autor przebudowuje"]
    I --> J["Równolegle<br/>pnpm verify · reviewer-behavior · nowy reviewer-shape"]
    J --> K["Jedna paczka poprawek → PR → zielone CI → merge"]
```

- **Jedna zgoda.** Pytania padają raz, przed kodem, każde z przykładem i zaleceniem. Potem agent zatrzymuje się tylko wtedy, gdy uzgodnienia nie da się spełnić, brakuje czegoś od człowieka, w grę wchodzi produkcja lub dane, kontrola nie przechodzi po trzech naprawach albo ktoś się sprzeciwi.
- **Jeden dokument.** `.features/<id>/SPEC.md` trzyma prośbę, zachowanie w punktach, wynik każdej awarii i wyścigu oraz projekt. SPEC wiąże zachowanie, nie kształt kodu, więc recenzent może kazać zbudować to prościej.
- **Dwóch recenzentów, którzy nie widzieli rozmowy.** [`reviewer-shape`](backend/.claude/agents/reviewer-shape.md) szuka powtórzeń, zbędnych części i miejsc, w których następna zmiana po cichu się nie uda. [`reviewer-behavior`](backend/.claude/agents/reviewer-behavior.md) szuka szkód dla ludzi: awarii w połowie, wyścigów, limitów, starych danych.
- **Kod bez komentarzy.** Znaczenie niosą nazwy, małe funkcje i testy, a powód stoi w SPEC. Pilnuje tego `check:comments`. Wyjątkiem są dyrektywy, których wymaga narzędzie.

Nie ma hooków, biletów, plików stanu ani osobnych poleceń procesu. Stan pracy to gałąź, SPEC i otwarty PR.

## Co pilnuje kodu

`pnpm check` (kilka sekund) i `pnpm verify` (całość, około 15 sekund na przykładzie, ta sama w CI):

| Kontrola | Co odrzuca |
| --- | --- |
| [`check:policy`](backend/tools/architecture/check.ts), `check:graph` | Import z pominięciem publicznego API modułu, cykl, I/O w domenie, bazę poza adapterem, `process.env` i sieć poza aplikacją, bibliotekę spoza listy, wyciszoną diagnostykę, poluzowany `tsconfig` |
| `check:types`, `check:lint` | `any`, `!`, podwójne rzutowania, połknięte odrzucenia, kwotę zamienioną po cichu na zero, słabe asercje i pominięte testy |
| `check:comments` | Komentarz w kodzie |
| `check:dead`, `check:duplicates` | Martwe pliki i eksporty, klony w kodzie produkcyjnym od 8 linii i 70 tokenów |
| `check:routes`, `check:flow`, `check:cards` | Różnicę między kontraktem, statycznym śladem trasy do SQL i działającym Fastify, scenariusz z karty bez testu |
| `test:db` | Uprawnienia: każdy moduł ma własny schemat, właściciela i login, a cudza tabela musi odpowiedzieć `SQLSTATE 42501` |
| `test:http` | Każdy scenariusz z kart, po TCP, na prawdziwym PostgreSQL bez Dockera |
| `test:mutation`, `check:survivors` | **Każdą** zmianę logiki, której nie zauważył test jednostkowy (Stryker, zawsze od zera), i pakiet bez takich testów |

`pnpm test:harness` sprawdza same kontrole: podsuwa im zepsute warianty. Kody błędów opisuje [`architecture.md`](backend/docs/agents/architecture.md).

## Porównanie z `tstack`, `pstack` i `mattpocock/skills`

Wszystkie procesy dostały te same zadania na kopii prawdziwego backendu (ten sam stos), ten sam model (Opus 5.6, high) i te same odpowiedzi właściciela. Działanie sprawdzały ukryte testy HTTP zamrożone przed startem. Kod oceniało na ślepo po trzech recenzentów. Skala 1–10, **10 jest najlepsze, a slop 10 znaczy brak slopu**.

> Trwa większe porównanie: osiem nowych zadań i sześć procesów, także `addyosmani/agent-skills` i poprzednia wersja tego repozytorium. Jego wyniki zastąpią poniższe tabele.

**Sześć trudnych zadań** (ukrywanie kart, eksport, częściowa dostawa, usunięcie mechanizmu, rezerwacje, wymiana stronicowania), średnie. Tutaj pracowały dwie wcześniejsze wersje tego tekstu, bez kroku „zmniejszanie”:

| Proces | Slop | Projekt | Czytelność | Utrzymanie | Poprawność | Koszt | Czas |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **ten, z dwoma projektami** | **7,1** | **7,6** | **7,2** | **7,6** | **7,4** | 27 USD | 70 min |
| `pstack` | 6,0 | 6,7 | 6,6 | 6,1 | 6,8 | 21 USD | 56 min |
| `tstack` | 5,8 | 6,6 | 6,2 | 5,9 | 7,4 | 16 USD | 54 min |
| `mattpocock/skills` | 5,9 | 6,1 | 6,1 | 5,8 | 7,3 | 20 USD | 59 min |

**Egzamin końcowy** na zadaniu, którego proces wcześniej nie widział (scalanie dwóch kart kontrahenta, zapisy w czterech modułach, awaria możliwa w połowie):

| Proces | Ukryte testy | Slop | Projekt | Czytelność | Utrzymanie | Poprawność | Koszt | Czas | Linie |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **ten** | 22/22 | **7,3** | **8,0** | **6,3** | **8,0** | 7,7 | 40 USD | 94 min | **495** |
| `tstack` | 22/22 | 4,7 | 6,0 | 6,0 | 5,0 | 7,0 | **12 USD** | **40 min** | 690 |
| `pstack` | 22/22 | 4,0 | 5,7 | 5,7 | 4,7 | **8,0** | 27 USD | 59 min | 737 |

Jak to czytać:

- **Ten proces kupuje utrzymanie, nie prędkość.** Reguła stoi raz, zamiast w czterech modułach, a zapomniana kolumna oblewa test. Kosztuje to mniej więcej dwa do trzech razy tyle co `tstack`.
- **Mała zmiana jest tania.** Na przykładzie z tego repozytorium zmiana statusu błędu zajęła 4 minuty i 2,5 USD, a limit rabatu z ponawianiem starych zamówień 16 minut i 8,5 USD, od prośby do sprawdzonego commita.
- **Nie wygrywa zawsze.** Przy usuwaniu mechanizmu lepsze były `tstack` i `pstack`. Przy raporcie zużycia `pstack` wygrał z wcześniejszymi wersjami, a z późniejszą zremisował.
- **Komplet punktów nie znaczy braku błędów.** Gdy dwie karty z ofertą na ten sam materiał scalano naraz z tą samą trzecią, kod tego procesu w 45 z 60 prób odpowiedział jednej osobie błędem 503 i dopiero ponowienie kończyło sprawę. Nic nie ginęło, ale `tstack` i `pstack` obsłużyły to od razu. Znalazła to dopiero dodatkowa recenzja po egzaminie.
- **To mała próba.** Po jednym przebiegu na zadanie, jeden model. Różnice poniżej 0,7 punktu to szum. Dzisiejszy tekst procesu różni się od tego z egzaminu dwiema poprawkami: o indeksach i o danych w testach wyścigów.

Poprzednia wersja tego repozytorium, z maszyną stanów, biletami i recenzją każdego z ośmiu etapów, ukończyła w dwie godziny jedno z trzech pierwszych zadań, za 46 USD. Dlatego jej tu nie ma.

## Kiedy wybrać co innego

- Liczy się tempo i cena, a kod pożyje krótko: `tstack`.
- Inny stos niż Fastify, TypeScript i PostgreSQL: kontrole stąd się nie przeniosą. Sam [`factory`](backend/.agents/skills/factory/SKILL.md) i dwóch recenzentów to trzy pliki tekstowe, które łatwo przepisać na swój projekt.

## Szybki start

Potrzebne są Node 24 (od 24.20), pnpm 11.25.0, Git i Linux, macOS albo WSL na koncie innym niż `root`.

```sh
mkdir ../my-project && git archive HEAD:backend | tar -x -C ../my-project
cd ../my-project
git init -b main && git add -A && git commit -m "Start"
pnpm install --frozen-lockfile
pnpm verify
```

Otwórz `../my-project` w swoim kliencie i pisz zwykłym językiem. W T3 Code dobrze działa jeden wątek, jeden worktree i jedna zmiana.

```sh
pnpm dev                  # Fastify i tymczasowy PostgreSQL
pnpm check                # szybkie kontrole
pnpm verify               # wszystko, czego wymaga PR
pnpm flow POST /orders    # ślad od trasy do SQL
pnpm card POST /orders    # scenariusze trasy i ich testy
pnpm skills:sync          # po zmianie procesu: kopie dla Claude Code i Codex
```

Przykład w środku (`orders` i `billing`) zakłada zaufanego klienta i nie ma uwierzytelniania.

## Co gdzie leży

- [`backend/`](backend/README.md): samodzielny starter.
  - Dla agenta i programisty (EN): [`AGENTS.md`](backend/AGENTS.md), [`ARCHITECTURE.md`](backend/ARCHITECTURE.md), [`operations.md`](backend/docs/agents/operations.md), [`database.md`](backend/docs/agents/database.md), [`new-module.md`](backend/docs/agents/new-module.md), [`architecture.md`](backend/docs/agents/architecture.md).
  - Dla osoby, która zleca zmiany (PL): [`pierwsze-uruchomienie.md`](backend/docs/pierwsze-uruchomienie.md), [`rozmowa.md`](backend/docs/rozmowa.md), [`publikacja.md`](backend/docs/publikacja.md), [`baza-danych.md`](backend/docs/baza-danych.md).
- [`WYDANIE-V2.md`](WYDANIE-V2.md), [`przyklad-v2/`](przyklad-v2/SPEC.md), [`pilot/`](pilot/README.md), [`research/`](research/README.md), [`archiwum/`](archiwum/README.md): historia poprzednich wersji. Opisują proces, którego już nie ma.
