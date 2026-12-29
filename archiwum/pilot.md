# Czy wcześniejsze review wykrywa rzeczywiste błędy?

**Archiwum wydania Fastify Factory Vertical.** Ścieżki, komendy i liczby w tym raporcie dotyczą wcześniejszego ZIP-a `fastify-factory-vertical.zip`. W obecnym starterze korzystaj z [mapy systemu](../backend/ARCHITECTURE.md) i [opisu pracy z agentem](../backend/docs/rozmowa.md).

**Tak w tej próbie.** Recenzent testów wskazał nieobsłużony przypadek jeszcze przed rozpoczęciem wdrożenia. Sprawdziliśmy jego uwagę przez celowe wprowadzenie usterki. Zestaw HTTP bez nowej kontroli zaakceptował wadliwy kod. Po dodaniu jednej kontroli ten sam kod został odrzucony. To dowód skuteczności konkretnej asercji. Jeden pilotaż nie mierzy średniej liczby rund ani częstości błędów w produkcji.

## Zadanie w rozmowie

> Zrób mi taki feature, żeby nowe zamówienia akceptowały maksymalnie 40% rabatu. Zachowaj możliwość identycznego ponowienia starych zamówień do 50%, także po awarii wystawiania faktury.

Dostarczony starter pozostaje przy limicie 50%. Zmianę przeprowadzono w osobnym repozytorium z rozpakowanego kandydata wydania. Dokumenty i kod przykładu były w `pilot/` w tamtym ZIP-ie. Dzisiejszy katalog [pilot](../pilot/README.md) dotyczy podglądu ceny. Test opisuje pracę koordynatora i subagentów w tym środowisku. Decyzje użytkownika o specyfikacji i planie zasymulowano. Nie uruchamiano interfejsów T3 Code, Claude Code ani Cursor. Nie wysyłano danych do repozytorium zdalnego.

Wykorzystano wariant L21 z wcześniejszego porównania metod. Najpierw przeniesiono i rozszerzono testy. Po akceptacji CASES przeniesiono implementację w dwóch krokach, a następnie uaktualniono przykłady. Nie był to niezależny pomiar jakości generowania nowego kodu od zera.

## Najważniejsza uwaga z CASES

W bazie jest zamówienie za 101 centów z rabatem 50% i należnością 51. Istniejąca faktura opiewa na 1 cent. Ponowienie powinno zwrócić konflikt. Wcześniejszy test obejmował niespójną fakturę przy zerowym rabacie. Pozostawiał lukę w osobnej ścieżce obsługującej wyłącznie powtórzenia.

W kopii testowej celowo przechwycono `INVOICE_AMOUNT_CONFLICT` wyłącznie w tej ścieżce i zwrócono sukces. Przypadek C1 wymaga propagacji kodu błędu przez Orders.place, odpowiedzi HTTP 409 i zachowania obu wierszy w PostgreSQL. Kontrolę dla zerowego rabatu pozostawiono.

| Kod w kopii | Kontrola C1 | Wynik zestawu HTTP |
| --- | --- | --- |
| Poprawny | Tak | 30 zaliczonych |
| Z celową usterką | Nie | 29 zaliczonych, usterka niewykryta |
| Z tą samą usterką | Tak | Odrzucony, brak oczekiwanego błędu |

W trzeciej próbie Node raportuje dwa niepowodzenia. Dotyczą pojedynczego testu i grupy nadrzędnej. Polecenie `node pilot/probe.mjs` uruchomione z katalogu tamtej dystrybucji odtwarza tę próbę w tymczasowej kopii czystego startera. Jeśli wszystkie zależności są już w lokalnej pamięci pnpm, można dodać `--offline`.

## Wyniki pilotażu

| Kontrola | Wynik |
| --- | --- |
| RED po uwzględnieniu C1 | 30 zielonych i 13 czerwonych w Vitest. Wśród pojedynczych kontroli integracyjnych 25 zielonych i 4 czerwone |
| T1 | Publiczne Orders.place z prawdziwym PostgreSQL i obserwowanym portem Billing. Wybrany test przeszedł |
| T2 | POST /orders dla nowego zamówienia z rabatem 41%. Test odrzucenia przed zapisem przeszedł |
| Pełna kontrola kodu po zmianie | 43 testy Vitest, 140 kontroli harnessu, 30 pozycji zestawu HTTP razem z grupą nadrzędną. Wszystkie przeszły |
| Izolacja i mutacje | PostgreSQL odrzucił 26 zabronionych operacji. Wykryto 82 z 82 mutacji w pięciu plikach domeny i aplikacji |
| Dodatkowa kontrola wariantu limits | 297 sprawdzeń HTTP, 91 SQL i 4 wywołania przez Orders. Brak rozbieżności |
| Kontekst po wdrożeniu | TypeScript Compiler API pokazuje przejścia przez obie fasady i warianty operacji SQL. Po odświeżeniu Graphify potwierdził 5 wywołań. Rzeczywiste zapisy sprawdzono w testach |

13 czerwonych asercji dotyczy oczekiwanego pola decyzji w wewnętrznym porcie zapisu. Cztery niepowodzenia integracyjne pokazują różnicę w zachowaniu. Status RED sam nie rozstrzyga, czy test wyłapuje pożądany błąd. Dlatego recenzent dostaje również diff, tabelę decyzji i wyniki przebiegu.

## Zwykła zmiana

Osobna próba doprecyzowała jednostkę kwoty w dokumentacji. Przeszła siedem etapów, bez CASES i obowiązku wykonywania wycinków. Tu werdykty recenzentów oraz obie akceptacje były skryptowe. Wykonano prawdziwe `verify`, `check` i lokalną kontrolę CI.

[Zasady wyboru trybu i poprawiania testów](https://github.com/tomkwa/fastify-agent-harness/blob/f3eaff46f2db111cc41aa86d65aa8750fe1b22c5/backend/docs/agents/high-risk.md) · [Praca z czatu](../backend/docs/rozmowa.md) · [Weryfikacja](https://github.com/tomkwa/fastify-agent-harness/blob/f3eaff46f2db111cc41aa86d65aa8750fe1b22c5/backend/docs/agents/verification.md)
