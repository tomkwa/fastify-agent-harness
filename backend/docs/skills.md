# Procedury dla agentów

Otwórz katalog główny repozytorium i rozpocznij nową sesję. Zestaw zawiera 21 lokalnych procedur. Opisują kolejność pracy oraz komendy weryfikujące. Za odrzucanie naruszeń odpowiadają kontrole uruchamiane przez skrypty, hooki i CI.

| Klient | Instrukcje i źródło procedur | Przykład wywołania |
| --- | --- | --- |
| [Codex](https://developers.openai.com/codex/skills/) | `AGENTS.md` oraz `.agents/skills/` | `$module-integration` |
| [Claude Code](https://code.claude.com/docs/en/skills) | `CLAUDE.md` wczytuje `AGENTS.md`. Kopie procedur są w `.claude/skills/` | `/module-integration` |
| [Cursor](https://cursor.com/docs/context/skills) | `AGENTS.md` i katalog projektu `.agents/skills/`. Klient obsługuje też katalog Claude Code | Wybierz `module-integration` z menu `/` |

Dla zleceń produktowych agent sam stosuje [proces factory](factory-loop.md). W T3 Code, Codex i Claude Code wystarczy opisać żądaną zmianę w czacie. Skróty z tabeli służą do ręcznego wyboru procedur. Przy zmianach produktu procedury pomocnicze obowiązują w odpowiedniej fazie po spełnieniu jej warunków.

> Dodaj endpoint odczytujący kwotę faktury po numerze zamówienia. Dla nieistniejącej faktury ma zwracać 404.

Jeżeli klient nie pokazuje menu, wskaż mu bezpośrednio `.agents/skills/module-integration/SKILL.md`. W przypadku powtarzających się wpisów sprawdź wersję klienta i inne katalogi użytkownika. Cursor od wersji 3.17 ma [poprawkę dotyczącą duplikatów](https://forum.cursor.com/t/excessive-token-usage-cursor-auto-loads-too-many-skills-from-claude-skills-at-conversation-start/160677/16). Dodatkowa kopia w `.cursor/skills/` jest zbędna.

## Wybór procedury

W [trybie high](high-risk.md) `factory` automatycznie włącza etap `cases` po zaakceptowaniu planu. Agent korzysta wtedy z `write-tests` i zleca recenzję. W trybie standardowym robi to `implement-feature` przed wdrożeniem. Etap nie ma osobnego skrótu. Polecenie `build` wymaga ukończonej recenzji przypadków w tym trybie.

| Procedura | Kiedy ją uruchomić |
| --- | --- |
| `factory` | [Pełny przebieg oraz skróty idea, refine, spec, plan, build, review, ship](factory-loop.md) |
| `implement-feature` | [Wybór kontekstu, kontrakt i test przed implementacją](factory.md) |
| `trace-request` | [Prześledzenie endpointu HTTP od Fastify do tabel i sprawdzenie skutków](flow.md) |
| `trace-impact` | [Wyszukanie wywołań, istniejących reguł i powiązanych testów z Graphify](graphify.md) |
| `create-module` | Rejestracja nowego modułu i jego dozwolonych zależności |
| `add-use-case` | [Dodanie operacji w istniejącym module](operations.md) |
| `module-integration` | Połączenie modułów przez publiczne API i obsługa ponowień |
| `database-access` | Zmiana zapytania SQL, repozytorium lub puli połączeń |
| `add-migration` | Zmiana schematu i test uprawnień do nowych obiektów |
| `refactor` | Przebudowa kodu bez zmiany zachowania publicznego API |
| `anti-slop` | Wyszukanie martwego kodu, zbędnych domyślnych wartości i duplikatów |
| `write-tests` | Dodanie testu, który wykryje błąd przepuszczony przez obecny zestaw testów |
| `fix-architecture` | Naprawa obejścia fasady lub cyklu |
| `review-change` | Ocena skutków zmiany i jakości pokrycia testami |

## Aktualizacja

1. Edytuj tylko `.agents/skills/<nazwa>/SKILL.md`. Dla nowej procedury dodaj wiersz w tabeli w `AGENTS.md`. Nazwa katalogu i pole `name` muszą być identyczne. W nagłówku użyj dwóch jednoliniowych pól `name` i `description`, jak w istniejących plikach.
2. Uruchom `node tools/skills/sync.mjs`, aby odświeżyć kopie Claude Code w katalogach o tych samych nazwach. Kopie to zwykłe pliki, więc po rozpakowaniu ZIP-a działają bez dowiązań i generowania dodatkowych plików.
3. Uruchom `node tools/skills/sync.mjs --check`. Polecenie sprawdza katalog, nazwy, nagłówki i zgodność wygenerowanych kopii. Zmiana końców linii LF na CRLF jest dozwolona. Zatwierdź oba zestawy razem.
4. Przy usuwaniu procedury usuń jej wpis w tabeli i oba odpowiadające mu katalogi. Skrypt nie usuwa cudzych plików.

Kontrola zgodności plików działa offline. Widoczność w menu i wybór procedury przez model zależą od klienta i ustawień sesji. Konfigurację hooków i wymogi zaufania opisuje [osobny dokument](hooks.md).
