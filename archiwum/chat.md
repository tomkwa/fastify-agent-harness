# Archiwalna próba przejścia od wiadomości do specyfikacji

W tej wcześniejszej próbie użytkownik chciał odrzucać także identyczne ponowienia powyżej 40%. Tego wariantu dotyczą cytat i dokumenty w [examples/chat](examples/chat/SPEC.md). W [późniejszym pilotażu](pilot.md) klient może ponowić zapisane zamówienie z rabatem 41–50% i uzupełnić brakującą fakturę. [Bieżący opis rozmowy](../backend/docs/rozmowa.md) zaczyna się od tego drugiego wariantu.

Próba objęła dwa niezależne wątki ze świeżym kontekstem. Agentom dostarczono katalog projektu, jego instrukcje i wiadomość po polsku. Nie podawano komendy, nazwy procedury, nazwy gałęzi ani oczekiwanego etapu.

## Zlecenie zmiany

> Zrób mi taki feature, żeby przy składaniu zamówienia dało się dać rabat maksymalnie 40%. Powyżej 40% chcę błąd 400, również przy ponowieniu. Bez ruszania istniejących danych.

Agent pracował w nowym worktree z lokalną gałęzią `t3/mock` utworzoną na commicie `main`. Sam wybrał `factory` i podwyższone ryzyko zmiany kwot. Utworzył gałąź `feature/order-discount-cap`. Prześledził przepływ żądania, sprawdził dotychczasowe testy HTTP i zlecił osobnym recenzentom ocenę pomysłu, doprecyzowania i specyfikacji. W głównym katalogu roboczym pozostała niezmieniona gałąź `main`.

Po [trzech recenzjach](examples/chat/reviews.json) proces zatrzymał się na [specyfikacji](examples/chat/SPEC.md) i poprosił o decyzję użytkownika. Nie powstał plan. Zmiany w Git dotyczyły wyłącznie dokumentów i stanu zadania w `.features/`.

Ważna konsekwencja pojawiła się przy analizie ponowień. Dawne zamówienie z rabatem 50% mogło zostać zapisane przed awarią fakturowania. Odrzucenie takiego ponowienia kodem 400 pozostawi brakującą fakturę. Zmiana rabatu na 40% pod zajętym identyfikatorem skończy się konfliktem 409. Tę konsekwencję warto omówić przed zgodą.

## Pytanie o działanie

> A jak działają rabaty w obecnej wersji? Gdybym kiedyś chciał dodać limit 40%, co by to oznaczało dla ponowienia?

Agent wyjaśnił obecną logikę i skutki hipotetycznego limitu. Git potwierdził czysty katalog i brak nowej gałęzi w tym wątku. W kopii przeznaczonej na pytanie nie zainstalowano TypeScriptu. Agent odczytał kod i testy po nieudanej próbie wykonania `pnpm flow`.

## Zakres sprawdzenia

- Rozmowę i rzeczywiste delegowanie sprawdzono w środowisku roboczym Codex. Worktree Git odwzorował warunki nowego wątku. Nie uruchamiano interfejsu T3 Code ani pełnej sesji z modelem Claude.
- Codex 0.172.0-alpha.2 wykrył projektowe `factory` z nowym opisem. Claude Code 2.1.353 zgłosił przy inicjalizacji zarówno `factory`, jak i `sol-reviewer`. Sprawdzono zgodność `t3.json` z [opublikowanym schematem](https://t3.codes/schema/t3.json).
- W ówczesnym demo drogę przez siedem etapów do szkicu PR odtworzono lokalnie na zapisanych odpowiedziach, w tym dwóch rundach poprawek i dwóch symulowanych zgodach. [Obecne demo](https://github.com/tomkwa/fastify-agent-harness/blob/f3eaff46f2db111cc41aa86d65aa8750fe1b22c5/backend/examples/order-discounts/REPORT.md) ma osiem etapów. Próba nie publikowała PR. W [poprzednim wydaniu](native.md) sprawdzono też wznowienie po zgodzie na specyfikację i drugą pauzę na planie.
- Agent rozpoznaje intencję na podstawie treści i instrukcji projektu. Lokalny mechanizm nie odgaduje zgody z tekstu użytkownika. Nie gwarantuje też, że każdy model w każdej sesji wykona instrukcje poprawnie. Włączone hooki odrzucają rozpoznawane próby edycji przed zgodami. Zapis z powłoki może ominąć tę warstwę. Weryfikacja CI kontroluje spójność przebiegu i testy, bez uwierzytelnienia autora zgody.

## Wyniki weryfikacji technicznej

| Kontrola | Wynik |
| --- | ---: |
| Mechanizmy projektu, inicjalizacja, gałęzie, hooki, CLI i próby obejścia | 132/132 |
| Fastify przez TCP i PostgreSQL | 18/18 |
| Odrzucone niedozwolone operacje ról bazy | 26/26 |
| Mutacje w badanym kodzie wykryte przez testy | 78/78 |
| Integracje z rzeczywistym Graphify i MCP | 6/6 |

[Pełny log kontroli](chat-verify.txt) zawiera wyniki `pnpm verify` oraz `pnpm test:graph:live`. Ścieżki lokalne znormalizowano.
