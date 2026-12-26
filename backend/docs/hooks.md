# Hooki dla agentów i Git

[Hook przed edycją](../tools/hooks/factory.mjs) kontroluje `apply_patch` w Codex oraz `Edit`, `Write` i `MultiEdit` w Claude Code i Cursor. Wymaga aktywnej konfiguracji klienta i rozpoznanej ścieżki. Zasady zależą od [etapu pracy](factory-loop.md).

| Stan | Co obejmuje kontrola przed edycją |
| --- | --- |
| Poza `feature/<id>`, również na `main` | Blokuje rozpoznawane zapisy TypeScript w `apps/` i `packages/`, SQL w `db/` i testy w `tools/db/` |
| Gałąź funkcji przed zgodą na SPEC i recenzją PLAN | Dopuszcza wyłącznie Markdown w katalogu aktywnej funkcji |
| `standard` po recenzji planu | Otwiera edycję kodu i testów |
| `high` po recenzji planu | Oprócz dokumentów funkcji dopuszcza pliki testowe `packages/*/tests/*.test.ts` i `tools/db/http.test.mjs` |
| `high` po recenzji CASES | Dopuszcza wdrożenie. Zmiana ocenionych testów wymaga [ponownego RED i recenzji](high-risk.md) |

Próba zapisania testu wraz z kodem produkcyjnym przed pozytywną recenzją CASES w trybie `high` blokuje całą taką edycję. Zmiana wcześniej ocenianej wersji może ponownie zablokować zapis. Na gałęzi funkcji powód odmowy wskazuje to, czego brakuje w bieżącym stanie: zgodę na SPEC, recenzję PLAN, pozytywną recenzję CASES albo `pnpm factory rebase <id>` po wprowadzeniu nowszego `main`, razem z następnym krokiem. Sprawdź `pnpm factory status <id>`. Powłoka, narzędzia poza konfiguracją i wyłączone hooki mogą ominąć kontrolę. Skrypty CLI same tworzą pliki stanu. Nie edytuj ich ręcznie.

## Pierwsze uruchomienie

Otwórz katalog startera jako główny katalog repozytorium i projektu w edytorze. W podkatalogu innego repozytorium działają hooki agentów, a hooki Git nie. Skrypty zakładają powłokę POSIX, Node 24, Git i pnpm w `PATH` procesu agenta. W Windows użyj WSL z zainstalowanymi w nim narzędziami. Przed włączeniem hooków przejrzyj konfiguracje, skrypty i komendy z `package.json`. Uruchamiają kod z bieżącej kopii repozytorium.

W trybie czatu przygotowaniem zależności zajmuje się agent. Przy ręcznej diagnostyce użyj [sekcji README](../README.md), a następnie `pnpm exec lefthook validate` i `pnpm test:hooks`.

| Środowisko | Aktywacja i sprawdzenie |
|---|---|
| Codex | Otwórz zaufane repozytorium i sprawdź `.codex/hooks.json` w `/hooks`. Zatwierdź cztery hooki po sprawdzeniu kodu. Po zmianie ich definicji sprawdź zaufanie ponownie. |
| Claude Code | Otwórz projekt z `.claude/settings.json`. Przejrzyj ustawienia w `/hooks` i potwierdź zaufanie do projektu. |
| Cursor | Otwórz katalog z `.cursor/hooks.json`. Sprawdź listę i logi w ustawieniach Hooks. Projekt używa formatu `version: 1`. |
| Git | `pnpm exec lefthook run pre-commit` wykonuje kontrolę plików dodanych do indeksu. Przed `git push` hook uruchamia `pnpm check` na wysyłanym commicie. Jeśli pliki na dysku się od niego różnią, sprawdza go w czystej kopii tymczasowej. Ręczne `pnpm exec lefthook run pre-push` bez danych na wejściu sprawdza bieżące pliki. Pre-push nie uruchamia testów HTTP. |

Jeżeli konfiguracja nie jest widoczna, otwórz nową sesję. Polityka organizacji może wyłączyć hooki projektu. Po aktualizacji klienta porównaj jego format wejścia z testem w `tools/hooks/contract.test.mjs`.

## Delegowanie i zgody

Przy zwykłej wiadomości `UserPromptSubmit` przekazuje krótkie, stałe przypomnienie o procesie. Nie klasyfikuje języka, nie wyciąga identyfikatora, nie zapisuje zgód i nie uruchamia CLI. Dla poprawnego nagłówka `$factory <id>` lub `/factory <id>` może podać nazwę zadania. Kiedy klient nie obsługuje tego hooka, decyzja o użyciu [procedury](../.agents/skills/factory/SKILL.md) nadal wynika z instrukcji projektu. Po odpowiedzi w czacie główny agent sprawdza aktualny etap i przekazuje wyraźną zgodę do lokalnego narzędzia.

## Przed generowaniem kodu

Przy nagłówku `[flow POST /orders]` hook UserPromptSubmit uruchamia lokalny TypeScript Compiler API. Zwraca maksymalnie 5200 znaków raportu lub instrukcję odczytu z CLI. Limit czasu w konfiguracjach wynosi 15 sekund. Testy `pnpm test:flow` wykonują komendy z obu plików konfiguracji. Cursor korzysta z reguły nakazującej analizę przed edycją. [Instrukcja i przykład](flow.md).

[Przykłady i przepływ](factory.md) opisują nowy hook UserPromptSubmit w Codex i Claude Code oraz regułę Cursor. Po instalacji lub zmianie komend uruchom `pnpm test:brief`. Polecenie sprawdza wejścia i wyjścia hooków, w tym brak odbicia treści promptu w kontekście.

Hook z nagłówkiem zadania czyta również sprawdzony [graf Graphify](graphify.md). Nie startuje Pythona, serwera MCP ani aktualizacji. Dla niezgodnego indeksu przekazuje instrukcję sprawdzenia źródeł. Testy tej ścieżki uruchamia `pnpm test:graph`.

## Kiedy i co działa

1. **Po edycji** Codex przekazuje patch przez `PostToolUse` dla `apply_patch`. Claude Code używa `PostToolUse` dla `Edit`, `Write` i `MultiEdit`. Cursor używa `postToolUse` dla `Write`, żeby przekazać agentowi `additional_context`. Gdy brakuje ścieżki w wyniku Cursor, adapter szuka zmienionych i nowych plików przez Git.
2. **Oxlint** dostaje istniejące pliki TypeScript z katalogów `src` i `tests` pod `apps/*` oraz `packages/*`. Limit wynosi 8 sekund. Przekazywane są osobne argumenty po `--`. Ścieżki po rozwiązaniu dowiązań muszą nadal należeć do dozwolonych katalogów. Hook nie cofa ani nie nadpisuje zmian. Zapis przez powłokę lub inne narzędzie może ominąć tę szybką kontrolę.
3. **Przy kończeniu tury** adapter uruchamia `pnpm check:agent` z limitem 90 sekund, gdy Git wykrywa zmiany lub gdy stan repozytorium jest niedostępny. Dotyczy to także zmian sprzed tury. Czyste repozytorium po lokalnym commicie pomija tę kontrolę. W razie błędu Codex i Claude otrzymują `decision: block` z instrukcją, Cursor otrzymuje `followup_message`. Wyjątkiem jest zapisany RED w trybie `high`, opisany niżej. Jeśli w katalogu są zmiany, a gałąź funkcji zawiera już nowszy `main`, hook wymaga `pnpm factory rebase <id>` nawet po udanych kontrolach, dopóki CLI nie zapisze nowej bazy.
4. **Jedna próba poprawki** jest dozwolona, gdy `stop_hook_active` ma wartość `false` albo Cursor zgłasza `status: completed` i `loop_count: 0`. Przy kolejnym zatrzymaniu agent powinien już sam wykonać weryfikację i zgłosić pozostałe problemy. Wadliwy lub nieznany stan pętli kończy działanie adaptera bez żądania kontynuacji.
5. **Git** sprawdza aktualną zawartość plików wskazanych przez indeks. Przy częściowym `git add` może się ona różnić od zawartości commitu. Na gałęzi `feature/<id>` pre-commit przyjmuje tylko kompletną funkcję, jak `pnpm factory check <id>`, a odmowę podaje jednym komunikatem `[FACTORY]`. Wyjątkiem jest commit scalenia, które wprowadza dokładnie `main` lub `origin/main` (np. po rozwiązaniu konfliktu w `git merge main`). Przechodzi z następnym krokiem `pnpm factory rebase <id>`, bo dopiero ten commit pozwala zapisać nową bazę. Całość sprawdzają następny commit funkcji i CI, tak jak po `git rebase main`, przy którym Git nie uruchamia pre-commit. Hooki lokalne można pominąć. Na serwerze wymagaj zielonego CI dla wersji kodu przeznaczonej do scalania.

**Zapisany RED w trybie `high`.** Na gałęzi `feature/<id>` z ryzykiem `high`, gdy `red.json` jest aktualny dla tej funkcji, jej bazy i testów w indeksie, adapter może powtórzyć części RED z zapisanymi porażkami. Uruchamia testy jednostkowe, jeśli `red.json` zapisuje ich porażki, oraz `pnpm test:http`, jeśli zapisuje porażki HTTP. Porównuje skróty raportów posortowanych według pliku. Zgodność potwierdza te same wyniki testów i rodzaj porażki (asercja w pliku testów akceptacyjnych). Raport nie zawiera treści błędu ani oczekiwanej i faktycznej wartości. Gdy zgadza się raport i pozostałe kontrole przechodzą, tura może się zakończyć. Codex i Claude dostają `systemMessage` z następnym krokiem. Cursor dostaje pusty wynik, bo jego `followup_message` zawsze kontynuuje pracę.

W trakcie recenzji CASES dopuszczalna jest jeszcze jedna porażka: `check:cards` z brakiem wiersza karty wyłącznie dla tytułów z wierszy Proof, które `pnpm factory red` zapisał w `red.json` jako kotwice (`anchors`). Ten wiersz dopisuje się dopiero w BUILD. Hook sam liczy tytuły bez wiersza (`unmappedTitles` w [operation.mjs](../tools/context/operation.mjs)) zamiast czytać log, więc nie istnieje przełącznik, który agent mógłby ustawić. Każdy inny błąd kart, nowy test kontrolny z ID bez wiersza i ta sama porażka po zatwierdzeniu CASES nadal blokują.

| Stan funkcji | Reakcja hooka przy zmianach w katalogu roboczym |
| --- | --- |
| Nowszy `main` w gałęzi, bez `pnpm factory rebase <id>` (każde ryzyko) | Blokada z następnym krokiem `pnpm factory rebase <id>`, także gdy kontrole przechodzą. W trybie `high` z zakazem osłabiania testów akceptacyjnych |
| `high`, etap CASES bez aktualnego RED (brak, nieaktualny, testy zmienione poza indeksem) | Blokada z następnym krokiem, zwykle `pnpm factory red <id>`, także gdy kontrole przechodzą. Testy HTTP mogą zawodzić niezauważone przez `pnpm check:agent` |
| RED zapisany, recenzja CASES w toku lub zwróciła uwagi | Koniec tury, gdy zawodzi dokładnie zapisany RED, ewentualnie z opisanym brakiem wiersza karty. Hook porównuje także porażki HTTP zgodnie z zasadami poniżej |
| CASES zatwierdzone, przed pierwszym `slice` | Przy nieudanej kontroli dopuszczalny jest tylko zapisany RED, już bez wyjątku dla brakujących wierszy kart. Następny krok to `pnpm factory slice` |
| Wdrażanie w toku, `check:agent` zgłasza inną porażkę niż zapisany RED | Jedna kontynuacja ze wskazaniem następnego kroku. Samo niepowodzenie HTTP może pozostać niewidoczne |
| Wszystkie zadania zielone | Hook nadal sprawdza `pnpm check:agent`. Same wyniki `slice` nie gwarantują przejścia całego zestawu |

Inne błędy wykryte przez `check:agent` nadal blokują, podobnie jak rozbieżność przy porównaniu RED. Komunikat blokady w trybie `high` zabrania osłabiania testów akceptacyjnych. Jako jedyną drogę ich poprawy wskazuje [ponowne RED i recenzję CASES](high-risk.md). Funkcje `standard` i praca poza funkcją zachowują dotychczasowy komunikat, poza stanem z nowszym `main`, w którym dostają polecenie `pnpm factory rebase <id>`. Wyjątek opiera się na `red.json` i historii recenzji zapisanych przez CLI. Podrobienie go wymaga ręcznego zapisu tych plików przez powłokę, czyli tego samego, co obejście samej bramki CASES.

**Czego hook nie obejmuje.** `pnpm check:agent` nie uruchamia testów HTTP. Hook powtarza `pnpm test:http` tylko wtedy, gdy RED zawiera porażki HTTP i wcześniejsze kontrole pozwalają na porównanie. W trakcie recenzji CASES porównuje je nawet po udanym `pnpm check:agent`. Po zatwierdzeniu CASES robi to tylko przy nieudanej kontroli. RED zmierzony ponownie na czystej bazie po wcześniejszym zatwierdzeniu (`replay` w `red.json`) porównuje tylko przy porażce kontroli, bo wdrożenie w katalogu roboczym zmienia jego wynik. W BUILD `pnpm factory slice` sprawdza wybrany przypadek. Pełny zestaw HTTP wykonują `pnpm factory prove` i CI. Limit czasu hooka w konfiguracji klienta wynosi 100 s.

Adapter pobiera maksymalnie 32 768 znaków diagnostyki z początku wyjścia. Do kontynuacji dołącza do ośmiu identyfikatorów reguł i do trzech stałych wskazówek. Pełny komunikat zobaczysz, uruchamiając `pnpm check:lint` lub `pnpm check:agent`. Surowy tekst logu z kodu testowego nie staje się treścią kolejnego polecenia dla agenta.

## Zakres testów

Testy tworzą tymczasowe repozytorium z nazwą zawierającą spacje. Wczytują komendy z trzech konfiguracji, uruchamiają je z przykładowym JSON-em przez standardowe wejście i sprawdzają odpowiedzi. Używają lokalnego Oxlint, prawdziwego Git, pnpm i Lefthook. W małym projekcie testowym `check:agent` i `check` to kontrolowane komendy, które zwracają sukces albo `ARCH-001`. Testy obejmują działanie adapterów, próbę wstrzyknięcia polecenia przez nazwę pliku oraz ograniczenie pętli. `stop-red.test.mjs` prowadzi funkcję `high` przez prawdziwe CLI i `pnpm check:agent` z przełączanymi kontrolami. Sprawdza każdy stan z tabeli powyżej i przypadki, które muszą nadal blokować, w tym wprowadzenie nowszego `main` i RED HTTP z tytułem z ID i bez niego. Ponowną kontrolę kart zastępuje tam mała atrapa. Prawdziwe `unmappedTitles` sprawdza `tools/context/card.test.mjs`, a commit scalenia `main` przez zainstalowany pre-commit `tools/delivery/workflow.test.mjs`. Integrację z konkretną wersją interfejsu agenta i jego ustawieniami zaufania sprawdzisz w logach tej aplikacji.

## Dokumentacja formatów

- [Codex Hooks](https://developers.openai.com/codex/hooks/)
- [Claude Code Hooks](https://code.claude.com/docs/en/hooks)
- [Cursor Hooks](https://cursor.com/docs/agent/hooks)
- [Lefthook](https://lefthook.dev/configuration/)
