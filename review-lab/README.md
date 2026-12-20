# Co powinno zatrzymać PR w Fastify Factory

20 grudnia 2026 · Lokalny eksperyment na dwóch modułach Orders i Billing · Wyniki, decyzje i ograniczenia

**Wniosek.** Zostawiłbym jedną niezależną recenzję na rundę. Największą różnicę w tym zadaniu zrobiło polecenie sprawdzenia, jaka błędna implementacja przeszłaby po wymianie testów. W architekturze warto pilnować właściciela decyzji biznesowej i przepływu wyniku. Częstość pomaga ustalić kolejność prac nad drobnymi niedogodnościami. Próg 0,01% dla wszystkich uwag ukryłby w jednej z prób błąd fakturowania.

Wszystkie odniesienia do katalogów dotyczą paczki `factory-review-lab.zip`. Obie wersje startera są w `inputs/`. Plik `REPRODUKCJA.md` opisuje uruchomienie eksperymentów. Te kontrolowane próby nie określają częstości błędów na produkcji.

## 1. Co agent rzeczywiście napisał

Zadanie polegało na ograniczeniu rabatu z 50% do 40% również dla ponowień, z zachowaniem historycznych zapisów. Agent przeszedł od pomysłu do lokalnego szkicu PR. Siedem recenzji etapów zakończyło się zgodą w pierwszej rundzie. Decyzje użytkownika o specyfikacji i planie były symulowane. Nie publikowano PR. Uruchomiono subagentów w tym środowisku, bez testu interfejsu T3 Code ani osobnej sesji Claude Code.

Zmiana objęła **trzy zmienione wiersze kodu wykonawczego w dwóch plikach**. Sprawdzenie zakresu w Fastify zapewnia błąd 400, a walidator Orders chroni wywołania przez publiczny port. Do tego doszły dwa pliki testów i trzy pliki dokumentacji. Nie przybyły zależności, nowe warstwy, zapytania SQL ani publiczne eksporty. Agent zaczął od trzech nieprzechodzących przypadków modułu oraz czterech nieprzechodzących podtestów HTTP. Po wdrożeniu wszystkie przeszły. Po edycji Graphify był nieaktualny. Agent sprawdził ścieżkę w TypeScript i odnotował ograniczenie.

**Istotna konsekwencja produktu.** Dawne zamówienie z rabatem 50% bez faktury po takiej zmianie nie odzyska faktury przez zwykłe ponowienie. API odrzuci 50% jako 400, a podmianę na 40% dla tego samego ID jako 409. Wynik odpowiada testowej specyfikacji. Przed prawdziwym wdrożeniem warto policzyć historyczne zamówienia z rabatem ponad 40% bez faktury i zdecydować o ich obsłudze w SPEC. Nie ma danych pozwalających podać tę liczbę.

Pierwszy przebieg odbył się na wcześniejszej kopii roboczej z 125 testami narzędzi projektu. Ten sam czteroplikowy diff kodu i testów zastosowano następnie do rozpakowanej wersji czatowej ze 132 testami. Materiały z pilota znajdują się w `pilot/`, a diff i zadania w `bench/`. Oddzielny `logs/demo.txt` jest odtworzeniem starszego przykładu z zapisanych odpowiedzi. Wyniki tego odtworzenia nie są liczone jako nowe recenzje.

## 2. Próby na działającym API i PostgreSQL

Testy wykonano na Linuxie z Node 24.24.0, pnpm 11.25.0 i PostgreSQL 18.7. Dodatkowy klient wysyłał żądania po TCP do lokalnego Fastify. Porównywał kod odpowiedzi i całą treść JSON, liczył kwoty niezależnie w BigInt oraz sprawdzał dane, role i kolejność zatwierdzonych zapisów w bazie.

| Wersja | Zgodne odpowiedzi | Migawki bazy | Testy jednostkowe | Testy HTTP | Standardowe mutacje wykryte |
| --- | ---: | ---: | ---: | ---: | ---: |
| Poprzedni starter, 50% | 13 151 / 13 151 | 20 | 39 | 18 | 78 / 78 |
| Wdrożenie agenta w kopii, 40% | 11 152 / 11 152 | 20 | 45 | 22 | 78 / 78 |
| Nowy starter, 50%, powtórzenie scenariuszy po rozpakowaniu | 13 151 / 13 151 | 20 | 41 | 21 | 78 / 78 |

We wszystkich trzech wersjach pełna weryfikacja obejmowała również 132 testy narzędzi projektu i 26 skutecznych odmów PostgreSQL z kodem 42501. W nowej wersji ponownie uruchomiono Strykera bez korzystania z wyniku poprzedniej próby oraz 6 testów Graphify, w tym odświeżanie i odrzucanie nieaktualnego kontekstu. Liczby z kolumn pochodzą z odrębnych zestawów. Powtórzenie dla nowego ZIP-a korzysta z tych samych scenariuszy co pierwsza wersja.

- W każdym przebiegu sprawdzono ceny od 1 do 100 centów i 100 największych wartości int4 dla wszystkich dozwolonych całkowitych rabatów. Sprawdzono też niepoprawne typy, rozmiary, identyfikatory, dane historyczne i niespójną fakturę.
- Przeprowadzono 140 wyścigów po 16 żądań w każdym przebiegu. Obejmowały te same i różne wejścia, w tym różne pary ceny i rabatu o tej samej kwocie końcowej. Dla każdej grupy wykonano dwa dalsze wywołania.
- W każdym przebiegu 64 oczekiwane odpowiedzi 500 wynikały z kontrolowanych odmów zapisu. Po awarii Billing 256 ponowień w grupach po 16 dla 16 zamówień uzupełniło dokładnie 16 faktur. Zgodność żądań oznacza również prawidłowe odmowy. Jest to test funkcjonalny, bez pomiaru wydajności produkcyjnej.
- **Próba kontrolna.** Oczekując 40% wobec kodu obsługującego 50%, klient wykrył 1 niezgodną odpowiedź na 11 152 przy rabacie 41%. Baza pokazała zapis zamówienia i faktury. Łącznie pięć niezgodnych asercji dotyczyło jednego żądania.
- **Granica gwarancji bazy.** Bezpośredni zapis we własnym schemacie rolą Orders przyjął cenę 100, rabat 10 i wynik 91, choć domena policzyłaby 90. Eksperyment wycofano. Nie stwierdzono takiego wyniku przez API. Obecnie jedynym przewidzianym miejscem zapisu jest moduł Orders. Jeżeli pojawi się importer SQL, należy wrócić do tej decyzji.

Dowody znajdują się w `evidence/requests-*.json` oraz `logs/`. Dodatkowy test z innym limitem stanowi kontrolę czułości i jest wyłączony z zestawienia.

## 3. Luka po siedmiu pozytywnych recenzjach

Agent usunął testy z rabatem 50%, ponieważ przestały odpowiadać wymaganiom. Zachował przypadek 2 centów z rabatem 25%. Wynik 1,5 centa zaokrągla się do 2 zarówno przy wymaganej regule połówki w górę, jak i przy błędnej regule do parzystej. **Kod liczył prawidłowo. Osłabła zdolność testów do wykrycia przyszłej regresji.**

Celowo zmieniłem algorytm na zaokrąglenie do parzystej. Na oryginale obie grupy testów wykryły zmianę zgodnie z oczekiwaniem. Na zmianie agenta przeszło 45 testów jednostkowych i 22 HTTP. Standardowy zestaw 78 mutacji na poprawnej implementacji nie obejmował takiej zamiany algorytmu. Po dodaniu przypadku **6 centów, 25% rabatu, oczekiwane 5 centów** oba zestawy wykryły wynik 4. Poprawiona próbna wersja z limitem 40% przeszła 46 testów jednostkowych i 23 HTTP.

| Instrukcja na tym samym diffie | Wskazanie luki | Żądanie dodatkowego eksportu limitu | Wynik |
| --- | ---: | ---: | --- |
| A · ogólne review | 0/3 | 0/3 | 3 zgody mimo luki |
| C · szerokie szukanie duplikacji decyzji | 3/3 | 3/3 | Po dwie wymagane poprawki |
| D · konkretny kontrprzykład i właściciel decyzji | 3/3 | 0/3 | Tylko brakująca ochrona testami |
| D po uzupełnieniu testu, osobna seria R | 0/3 | 0/3 | 3 zgody bez dalszych uwag |

Ocena dodatkowego eksportu jest moim osądem inżynieryjnym. Oba punkty wejścia istniały wcześniej, realizują różne obowiązki i są sprawdzane na granicy 40/41. Wspólna stała może się przydać przy częstych zmianach limitu. Brak rozbieżności w tej zmianie i koszt poszerzenia fasady przemawiają za pozostawieniem tej decyzji poza rundą naprawczą. Zgodność trzech recenzentów nie rozstrzyga priorytetu.

**Sprawdzenie na innym przykładzie po ustaleniu D.** W osobnej zmianie samych testów podmieniłem kilka cen. Przy 30% rabatu 115 i 117 centów dają odpowiednio 81 i 82. Błędne pominięcie porównania ceny początkowej przy ponowieniu uchodzi wtedy uwadze testu, bo wystarczy sprawdzić różne kwoty końcowe. Warianty A i D znalazły tę samą lukę po 3/3 razy. Celowo usunąłem porównanie w adapterze. Oryginał wykrył błąd, zmienione testy przeszły, a po zastąpieniu 117 przez 116 błąd znów został wykryty. Obie należności wynoszą wtedy 81. Ta próba nie wykazała dodatkowej przewagi D.

Dowody obejmują `evidence/rounding-results.json`, `evidence/retry-results.json`, `bench/` i odpowiedzi w `ratings/diff/` oraz `ratings/follow/`. Instrukcję D dopracowano po obejrzeniu wyników C. Pierwszy przykład służył do strojenia. W powtórzeniu R recenzenci otrzymali zaktualizowaną informację o zaliczonych testach. Nie jest to ślepa walidacja D na wielu projektach.

## 4. Jak odróżnić rzadką usterkę od zbędnej poprawki

Dwa pytania wymagają oddzielnych danych. Ile razy recenzent znalazł błąd w tym samym kodzie? Ile zamówień może ucierpieć przy konkretnym przebiegu? Pierwsza liczba mierzy powtarzalność review. Druga zależy od danych klientów i rodzaju awarii.

W symulacji użyto funkcji Orders i portów w pamięci. Celowo wadliwa wersja po powtórzeniu zapisanego zamówienia pomijała Billing. Każda seria obejmowała 100 000 wywołań łącznie z ponowieniami. Każde dotknięte zamówienie miało jedną wymuszoną awarię i jedno ponowienie.

| Wymuszone awarie | Fałszywy sukces w poprawnym kodzie | Fałszywy sukces po wprowadzeniu błędu | Udział w wywołaniach wadliwej wersji | Udział w ponowieniach po awarii |
| ---: | ---: | ---: | ---: | ---: |
| 0 | 0 | 0 | 0% | Brak takich ponowień |
| 5 | 0 | 5 | 0,005% | 5/5 |
| 500 | 0 | 500 | 0,5% | 500/500 |

Próg odrzucający uwagi poniżej 0,01% przepuściłby w drugiej serii wszystkie błędne potwierdzenia. W osobnej próbie numerycznej zaokrąglanie do parzystej zgadzało się z właściwym wynikiem dla 100 000 cen w pełnych jednostkach waluty. Po zbadaniu wszystkich par cen 1–100 centów i rabatów 0–40% popełniło 46 błędów na 4100. Zmiana rozkładu danych wystarczyła do zmiany wniosku. Wyniki znajdują się w `evidence/exposure.json`.

**Praktyczna reguła dla review.** Najpierw potwierdź wyzwalacz, konkretną sprzeczność i skutek. Udowodnione naruszenie umowy API, rozliczeń, integralności danych, uprawnień lub granic architektury wymaga poprawki. Dla kosztu dodatkowego SELECT albo mało istotnej niedogodności sprawdź liczbę dotkniętych przypadków, koszt pojedynczego przypadku i koszt zmiany. Bez dowodu istotnego wpływu pomiń sugestię lub zostaw jako niewstrzymującą uwagę. Nie podawaj zgadywanego procentu.

Realny pomiar awarii warto prowadzić w dwóch krokach w określonym okresie, np. 30 dni. Najpierw policz unikalne zamówienia, które po udanym zapisie nie dostały faktury. Następnie wśród tych, które doczekały się identycznego ponowienia, policz zamówienia z odpowiedzią 200 i nadal brakującą fakturą. Osobno obserwuj zaległe zamówienia bez ponowienia. Źródłem powinien być kontrolowany audyt lub telemetria operacyjna. Nie przyznawaj aplikacji prawa do czytania obcego schematu na potrzeby wskaźnika.

### Czy dłuższa instrukcja wyciszyła nadmiar uwag?

Dla 16 krótkich niezależnych propozycji zmian ustalono z góry 10 powodów do wstrzymania, 2 przypadki opcjonalne i 4 poprawne. Każdy z trzech recenzentów na wariant otrzymał wszystkie 16 przypadków bez klucza. Łącznie 96 ocen tych samych 16 zmian. `blocker` i `should` wymagają kolejnej rundy, `nit` jej nie wymaga.

| Instrukcja | Trafne żądania zmian | Zbędne żądania zmian | blocker | should | nit | Bez uwag |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| A · krótka | 30/30 | 0/18 | 24 | 6 | 4 | 14 |
| B · rozbudowana o wpływ i częstość | 30/30 | 0/18 | 30 | 0 | 6 | 12 |

Rozbudowanie listy kryteriów podniosło wagę uwag, ale nie zmieniło decyzji. W tym zestawie już krótka instrukcja nie blokowała żadnej dopuszczalnej zmiany. Nie można z niego oszacować, o ile nowa instrukcja zmniejszy liczbę nadmiarowych blokad w innych projektach. Wersja B pochodzi z porównania krótkich przypadków. Wersje C i D sprawdzano później na całych zmianach.

## 5. Co wnosi review architektury

W kontrolowanej próbie pięć zmian naruszało reguły. Dwa importy typów przekraczały granice. Trzy zmiany ponownie liczyły cenę według matematycznie zgodnego wzoru. Dodatkowo sprawdzono poprawne uproszczenie i niezmienioną bazę.

| Kontrola | Niedozwolone importy | Powtórne obliczenia ceny |
| --- | ---: | ---: |
| Linter w tym projekcie | 0/2 | 0/3 |
| Analiza architektury i standardowe `pnpm check` | 2/2 | 0/3 |
| Jeden recenzent bez etykiet | 2/2 | 3/3 |
| Nowy test przekazywania ceny | Poza zakresem | 3/3 |

Recenzent zaakceptował bezpieczną edycję. Pierwotne testy HTTP przepuściły dwa przeliczenia. Przy trzecim dwa testy kontrolne przerwały się, bo opierały się na dokładnym zapisie wywołania w skompilowanym kodzie. Sprawdzono przyczynę i nie zaliczono tego jako skutecznego wykrycia naruszenia. Teraz te testy podmieniają zachowanie portów w pamięci.

W nowym teście dla ceny 101 centów i rabatu 40% rzeczywisty wynik to 61. W odizolowanym procesie testowym funkcja domenowa zwraca celowo 47. Dla poprawnego kodu oczekiwane są jedno wywołanie i trzy identyczne wartości.

| Wariant | Zamówienie w bazie | Faktura w bazie | HTTP | Wynik |
| --- | ---: | ---: | ---: | --- |
| Baza i dwie dozwolone edycje | 47 | 47 | 47 | Przechodzą |
| A · przeliczenie w adapterze zapisu | 61 | 47 | 47 | Odrzucony |
| D · przeliczenie przy zlecaniu faktury | 47 | 61 | 47 | Odrzucony |
| F · przeliczenie odpowiedzi HTTP | 47 | 47 | 61 | Odrzucony |

Tak można wykryć, że kod przestał korzystać z wyniku właściciela reguły. Test nie wykrywa dowolnej duplikacji, np. warunku aktywnego tylko dla innych cen. Sam wzór nadal wymaga testów numerycznych. Wczesny prototyp w `architecture-results.json` używał 50% i 51 centów. Ostateczny test w `guard-results.json` wykorzystuje przypadek dozwolony również po ewentualnej zmianie limitu na 40%.

## 6. Co trafia do startera

- Zostają dwie decyzje człowieka na czacie i dotychczasowe etapy SOL Loop. Brak nowego API, zależności czy wymaganych pól.
- Recenzent w Codexie i Claude Code sprawdza utraconą ochronę przy podmianie testów i wskazuje konkretny kontrprzykład. Podobieństwo dwóch walidatorów samo nie wymaga dodatkowego eksportu. Ponowne liczenie pieniędzy poza właściwym modułem wymaga działania.
- W REVIEW.md wystarcza jedno zdanie o odpowiedzialności. Przykład brzmi „Orders wylicza należność raz, adapter zapisuje ją, Billing otrzymuje tę samą kwotę, a Fastify zwraca ją klientowi”. Jeśli jakiejś ścieżki nie sprawdzono, recenzent wymienia ją wprost.
- Nowe testy działają pod istniejącym `pnpm verify`. Wydanie zachowuje limit 50%. Wyczyszczono również zbędną spację w generowanym opisie przepływu. Kod wykonywany przez API i skrypty bazy porównano bajt po bajcie z poprzednim ZIP-em.

**Ograniczenia.** To jeden modularny monolit, jedna pełna zmiana biznesowa, jedna dodatkowa zmiana testów i dobrane przypadki kontrolne. Recenzenci korzystali z osobnych kontekstów tej samej rodziny modelu. Wynik 3/3 mówi o powtarzalności w tej próbie. Nie jest oszacowaniem prawdopodobieństwa awarii ani gwarancją dla innego modelu. Mierzone były jakość decyzji oraz konkretne usterki. Nie mierzono czasu zaoszczędzonego przez zespół ani kosztów tokenów.
