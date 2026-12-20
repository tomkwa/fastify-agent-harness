# Czy wcześniejsze review skraca pracę nad zmianą?

**Włączyłbym wczesne review tylko przy istotnym ryzyku.** Najpierw ustaliłbym zachowanie całego systemu na konkretnych przykładach. Pierwszą implementację poprowadziłbym od wejścia przez moduły aż po trwały zapis. Po poprawkach sprawdzałbym zamknięte uwagi i skutki zmian. Pełny zestaw automatycznych kontroli nadal uruchamiałbym dla całej wersji.

W dwóch zadaniach wcześniejsza recenzja zmniejszyła liczbę uwag na końcu. Łączny nakład pracy wzrósł. Zmierzone minuty obejmują ten eksperyment na lokalnych kopiach startera. Próba nie daje podstaw do prognozowania oszczędności w innym repozytorium.

## Wynik porównania

Oba warianty dostały te same dwie specyfikacje, bazę i wymaganie dodania testów. Pierwszy dopuszczał swobodną kolejność pisania i jedno niezależne review dopiero na końcu. Drugi wymagał tabeli decyzji, uruchomienia testów na starej wersji i osobnego recenzenta przed rozpoczęciem implementacji. W obu wariantach recenzent końcowy oglądał kod i testy bez informacji o sposobie pracy. Sam autor osobno wracał do własnego diffu przed poznaniem wyniku końcowego review.

| Miara dla dwóch zadań łącznie | Review na końcu | Dodatkowe review przed kodem |
| --- | ---: | ---: |
| Uwagi P2 przed kodem | 0, bez tego etapu | 7 |
| Uwagi P2 w pierwszym zewnętrznym review gotowego kodu | 4 | 1 |
| Potwierdzone P0 lub P1 w tych czterech implementacjach | 0 | 0 |
| Powroty do autora po gotowej implementacji | 2 | 1 |
| Obowiązkowe przeglądy zewnętrzne z kontrolą poprawek | 4 | 5 |
| Dodatkowe sprawdzenia działania przed poprawkami | 786/786 | 786/786 |
| Symulacje błędnego zachowania wykryte przez testy HTTP autora przed poprawkami | 13/14 | 14/14 |
| Te same symulacje po poprawkach | 14/14 | 14/14 |
| Czas autorów do pierwszej pełnej implementacji | 314 s | 482 s |
| Czas autorów na powrót po końcowym review | 69 s | 42 s |
| Czas recenzentów w porównywanym procesie | 107 s | 132 s |
| Suma czasu poszczególnych sesji | **490 s** | **656 s** |

Wcześniejsza kontrola oszczędziła 27 sekund późniejszych poprawek. Suma wzrosła o 166 sekund, czyli około 34%. Czas obejmuje aktywne odcinki zgłoszone przez agentów, w tym uruchomienia poleceń, z pominięciem oczekiwania na wznowienie. Część sesji biegła równolegle. To orientacyjna miara pracy, bez szacowania ceny tokenów lub czasu oczekiwania użytkownika. Osobne próby samorecenzji, pełne ponowne recenzje do porównania metod oraz pomiary prowadzącego są poza tą sumą.

## Co się wydarzyło

**Rabat.** Nowe zamówienia dostają maksymalnie 40%. Zgodne ponowienie dawnego zamówienia z rabatem 41–50% ma nadal uzupełnić brakującą fakturę. Chodzi o inny kontrakt niż we wcześniejszym pilotażu, w którym każde żądanie powyżej 40% było odrzucane.

Autor pracujący bez wczesnego review zamienił test zmiany rabatu z 50% na 49% na przypadek 40% → 49%. W obu przypadkach końcowa cena jednego centa pozostała taka sama. Nowy test sprawdzał przejście przez granicę limitu, ale stracił zdolność wykrycia zrównania dwóch różnych historycznych rabatów. W osobnym zadaniu ten sam autor sam znalazł utratę ochrony. Identyczną uwagę zgłosił niezależny recenzent. Celowe pominięcie porównania procentów dla dwóch rabatów ponad 40% przeszło przed poprawką i zostało wykryte po niej.

Autor pracujący etapowo dostał wcześniej trzy uwagi dotyczące awarii odczytu, konfliktu 40% → 41% i różnych cen dających identyczną należność. Zachował również test historycznych rabatów. Końcowy recenzent przyjął zmianę bez uwag. Eksperyment nie rozdziela wpływu tabeli, testów i interwencji recenzenta.

**Identyfikatory zamówień.** Limit 128 wartości skalarnych Unicode i 256 bajtów UTF-8 miał obowiązywać w HTTP, Orders i Billing. Poprawne wpisy zachowują dokładną pisownię. Autor bez wczesnej recenzji sam zauważył, że jego testy przepuściłyby użycie długości UTF-16. Zewnętrzny recenzent wskazał również dwa inne braki. W drugiej wersji przed wdrożeniem padły cztery uwagi. Po wdrożeniu recenzent znalazł jeszcze jeden brak testu dotyczący Buffer. Sam autor wskazał trzy inne przykłady. Połączono je w jednym powrocie do autora.

Oba rozwiązania dotyczące identyfikatorów miały poprawne zachowanie w przygotowanych próbach. Zgłoszenie P2 oznaczało możliwą utratę ochrony testami. Nie każde P2 zasługuje na osobną rundę naprawczą.

## Co się dzieje, kiedy od nowa pytamy „co jeszcze jest źle?”

Trzy poprawione wersje poddano dwóm rodzajom recenzji. Recenzent znający pierwotne uwagi skontrolował ich zamknięcie oraz ryzyko wprowadzone poprawką. Świeży agent oglądał cały wynik od początku.

| Poprawka | Kontrola uwag i różnicy | Pełne nowe review |
| --- | --- | --- |
| Rabaty, L78b | Zgoda | Zgoda |
| Identyfikatory, I41b | Zgoda | 2 nowe P2 |
| Identyfikatory, I83b | Zgoda | 1 nowe P2 |

Nowe P2 dotyczyły istniejących wcześniej luk. Przynajmniej dwie okazały się przydatne. Zmiana liczenia znaków na grafemy umknęła testom I41b. Normalizacja klucza tylko podczas ponownego odczytu umknęła I83b, bo oba równoważne tekstowo zamówienia miały identyczne kwoty. Wystarczyło użyć odmiennych kwot. Dla dawnego ID z niedozwolonym dziś znakiem sprawdzono odrzucenie w dodatkowym teście, bez osobnej mutacji omijającej walidację po odczycie.

**Kontrola poważnego błędu.** W kopii I77 celowo zastąpiono liczenie wartości skalarnych w Orders liczeniem grafemów. Billing zachował poprawne sprawdzenie. Całe `pnpm check`, 65 testów jednostkowych i 22 HTTP nadal przechodziły. Niezależny przypadek z 129 wartościami skalarnymi, które tworzyły tylko 65 grafemów, dał HTTP 500 zamiast 400. W bazie pozostało jedno zamówienie bez faktury. Zarówno wąska kontrola poprawki, jak i pełne review wykryły P1. To jeden potwierdzony przykład. Nie mierzono czułości na wszystkie P1 ani na P0.

## Co sprawdziłbym przed pisaniem kodu

1. **Ustalić warunki brzegowe.** Dla rabatu istotne są jednocześnie istnienie klucza, tożsamość danych, limit i stan faktury. Każdy istotnie inny wynik powinien mieć przykład i oczekiwany stan bazy.
2. **Przewidzieć błędną implementację.** Jeżeli porównamy tylko końcową cenę, co przejdzie niesłusznie? Jeżeli walidatory policzą napis inaczej, który moduł może zdążyć coś zapisać?
3. **Przejść pierwszą ryzykowną ścieżkę w całości.** Najpierw jedna obsłużona sytuacja przez Fastify, Orders, Billing i PostgreSQL. Potem uzupełnienie pozostałych. To propozycja kolejnego wariantu procesu. W teście porównano konkretnie wcześniejsze review testów z review po implementacji.
4. **Sprawdzić dowód przed kolejną rundą.** Dla luki testowej podać złą implementację i potwierdzić, że przechodzi. Wygodne przypadki dodać w tej samej poprawce. Otwierać kolejną rundę przy istotnym skutku albo faktycznym osłabieniu ochrony.

Po obejrzeniu wyników przygotowałem jedną tabelę przykładów dla HTTP i obu publicznych metod, ze sprawdzeniem stanu PostgreSQL. Ten sam test przeszedł na obu poprawnych wariantach i zatrzymał po 6/6 celowych zmian w każdym. Przykłady dobrano po analizie wyników. Jest to pokaz regresji, a nie niezależna prognoza skuteczności.

## Ograniczenia i odtworzenie

Czterech autorów pracowało w osobnych kontekstach jednego modelu. Po jednym wykonaniu każdego wariantu dla każdego zadania. To lokalne próby etapu BUILD oraz review na bazie startera z Fastify i PostgreSQL. Bez pomiaru interfejsu T3 Code, osobnej sesji Claude Code, publikacji PR lub wdrożenia. Wcześniejszy przegląd i redagowanie testów wymusiły dodatkową pracę. Nie określono, jaka część różnicy wynika z wyborów poszczególnych agentów.

Przy przygotowaniu stanowiska odseparowałem instrukcje sterujące repozytorium. Przez to dwie pierwsze próby `check:skills` w wersjach bez wczesnego review zatrzymały się na braku pliku. Przywróciłem oba pliki i niezależnie odtworzyłem każdą łatkę na kompletnym starterze. L78 przed poprawką nie przeszedł kontroli przepływu SQL, ponieważ analizator nie śledził lokalnej zmiennej z zapytaniem. Po zmianie zapisu zapytania obie wersje rabatowe przeszły. Nie liczę problemu stanowiska jako wady kodu. Różne warunki pierwszych uruchomień ograniczają porównywalność czasu.

Dodatkowe 786 sprawdzeń obejmuje 392 asercje dla rabatów i 394 dla ID. Są to powiązane kontrole odpowiedzi, wywołań publicznych i stanu SQL. Próbę ID rozszerzono po zauważeniu braku przypadku kontrolnego UTF-16 oraz o surowe bajty i wybrane przypadki Unicode. Ostateczny identyczny zestaw uruchomiono dla obu wariantów. Autorzy nie mieli dostępu do tych wyników podczas pracy. Zestawy symulowanych awarii HTTP, podmian kodu i testów jednostkowych mają częściowo wspólny zakres. Nie należy dodawać ich wyników.

W paczce `factory-review-experiment.zip` znajdują się instrukcje odtworzenia w `REPRODUKCJA.md`, przykładowa procedura w `REVIEW.md`, łatki, odpowiedzi recenzentów i wyniki. Zmiany eksperymentalne pozostały poza właściwym starterem.
