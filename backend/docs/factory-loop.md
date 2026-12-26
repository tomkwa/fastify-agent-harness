# Od pomysłu do PR w jednej rozmowie

Otwórz w T3 Code, Codex lub Claude Code [samodzielny katalog projektu](../README.md#przygotuj-projekt). Użyj zalogowanego klienta z dostępem do narzędzi i delegowania. Włącz [hooki](hooks.md) po przejrzeniu ustawień. Po dodaniu profili rozpocznij nową sesję. Nie trzeba instalować usługi recenzującej ani konfigurować dodatkowych kluczy do modeli.

## Co wpisujesz

> Zrób mi taki feature, żeby nowe zamówienia akceptowały maksymalnie 40% rabatu. Zachowaj możliwość identycznego ponowienia starych zamówień do 50%, także po awarii wystawiania faktury.

Agent wybierze identyfikator, np. `historical-discounts`. Użyje gałęzi `feature/historical-discounts` oraz katalogu `.features/historical-discounts/`. Odpowiadaj w tym samym wątku. Jeśli wracasz po przerwie, w tym samym katalogu roboczym wystarczy „Kontynuuj zmianę limitu rabatów”. Po utracie kontekstu agent pokaże wersję dokumentu ponownie.

## Pierwsze otwarcie i T3 Code

- Na maszynie z projektem potrzebne są Git, Node 24 od 24.14 i pnpm 11.25.0. PostgreSQL w testach działa jako zwykły użytkownik systemu. Wybierz zaufany projekt i sesję, w której agent może czytać i zapisywać pliki oraz wykonywać polecenia. Klient może prosić o zgody na narzędzia.
- Dla nowego folderu bez historii Git pierwsze zadanie wykonaj w trybie lokalnym. Przy zleceniu wdrożenia agent uruchomi [inicjalizację](../tools/delivery/setup.mjs). Obejmuje wyłącznie pliki wymienione w `.starter.json` i sam manifest. Powstaje jeden lokalny commit startowy na `main`, bez zmiany globalnych ustawień. Zmodyfikowana kopia, repozytorium nadrzędne lub zastane pliki w indeksie wstrzymują inicjalizację. Plik `.starter.json` służy wyłącznie do odtworzenia stanu początkowego. Nie regeneruj go przy kolejnych zmianach.
- Dla gotowego repozytorium [t3.json](../t3.json) proponuje osobny worktree na nowy wątek i instalację z lockfile przed pracą. Zaimportuj akcje projektu, jeśli T3 o to poprosi. Ustawienia środowiska lub projektu mogą mieć pierwszeństwo. Gdy akcja się nie uruchomi, agent ma sprawdzić zależności i zainstalować je sam. Git i pakiety są obsługiwane przez agenta.
- Używaj jednego katalogu roboczego dla jednej funkcji. Nowa gałąź utworzona przez klienta może mieć własną nazwę. Przy czystym drzewie na tym samym commicie co `main` narzędzie tworzy w tym katalogu gałąź `feature/<id>`. Zachowuje pierwotną gałąź. Może też wykorzystać gotową lokalną `feature/<id>` bez zmian. Nie usuwa cudzych commitów ani plików.
- Do pierwszego zadania nie trzeba instalować MCP ani Pythona. Zależności i sprawdzenia wykonuje agent. Dodatkowe funkcje Graphify są opisane [osobno](graphify.md).

Dokumentacja T3 Code opisuje [konfigurację](https://t3.codes/docs/t3-json), [delegowanie](https://t3.codes/docs/subagents) i [pracę z wątkami](https://t3.codes/docs/thread-sidebar).

## Jak przebiega rozmowa

Główny agent dobiera poziom ryzyka, sprawdza istniejący kod i prowadzi pracę w tym samym katalogu. Na każdą rundę zleca ocenę jednemu nowemu [recenzentowi](reviewer.md). Dla zwykłej zmiany (`standard`) obowiązuje siedem etapów. Zmiany dotyczące pieniędzy, uprawnień, ponowień, częściowych zapisów, współbieżności, migracji, utraty danych, odpowiedzialności modułów lub publicznych kontraktów wymagają trybu `high`. Dochodzi wtedy etap `cases` pomiędzy planem a wdrożeniem.

| Etap | Co sprawdza recenzent | Dokument w `.features/<id>/` |
| --- | --- | --- |
| `idea` | Dosłowny cytat ze zlecenia, odbiorca i sposób pomiaru efektu | `IDEA.md` |
| `refine` | Czy ten efekt da się osiągnąć prościej | `REFINE.md` |
| `spec` | Przykłady, błędy, ponowienia i pytania, które wróciłyby później. Potem Twoja jedyna decyzja | `SPEC.md` z kryteriami AC1, AC2… |
| `plan` | Zadania, odpowiedzialność, dane, testy i wycofanie. Zgodność z zatwierdzoną SPEC | `PLAN.md` z zadaniami T1, T2… powiązanymi z każdym AC |
| `cases` tylko dla `high` | Czy testy na wersji bazowej wykazały brakujące zachowanie i chronią istniejące reguły | `CASES.md`, testy i wynik RED |
| `build` | Czy wdrożenie realizuje wymagania i przechodzi testy | `BUILD.md` z AC, RED, GREEN oraz `proof.json` |
| `review` | Czy cała zmiana, włącznie z nowymi plikami, powoduje regresję lub narusza granice modułów | `REVIEW.md` |
| `pr` | Czy wnioski, ryzyko i sposób wdrożenia wynikają z dowodów | `PR.md` z tytułem H1. Pod nim 1–3 zdania zwykłym językiem: kto co teraz może, czy zmienia się coś, z czego już korzystasz, i czy musisz coś zrobić. Dalej szczegóły |

Przy dodawaniu [operacji HTTP](operations.md) agent wybiera w planie [dowód dla każdego zadania](slice-evidence.md). Dzięki temu da się porównać, czy na wersji bazowej i po zmianie obserwowano ten sam test.

### Jedno zlecenie, kilka PR-ów

Przed specyfikacją agent sprawdza, czy zlecenie zawiera rzeczy, które przydadzą się osobno albo muszą na coś poczekać. Może wtedy podzielić zlecenie na kilka części, każdą z własną małą specyfikacją, planem i PR-em. Rzeczy, które bez siebie działałyby błędnie, zostają razem. Przy decyzji zobaczysz wszystkie części naraz, w kolejności i z zasadami. **Jedna zgoda obejmuje całość.**

Pełne teksty następnych części leżą w sekcji `Later PRs` w `REFINE.md` i razem z pierwszym PR trafiają na `main`. Po scaleniu agent sam zaczyna następną część i kopiuje jej tekst bez zmian. Program porównuje go z wersją na `main` i pilnuje kolejności. Inny, niepełny albo powtórzony tekst wymaga nowej zgody. Gdy część czeka na coś spoza kodu, np. na zaktualizowanie starych kas, agent kończy pracę i pisze, na jaki sygnał czeka. W nowej rozmowie wystarczy „Kontynuuj” razem z tym potwierdzeniem, np. „kasy wysyłają już złote, kontynuuj”.

### Jedna decyzja: specyfikacja

Jedno pytanie może paść od razu, zanim powstanie jakikolwiek dokument. Gdy prośba dotyczy jednej z kilku podobnych rzeczy, agent szuka zasady, która obejmie też pozostałe. Na „Kasa nr 1 ma drukować paragon po angielsku” zapyta np., czy pozostałe kasy też mają mieć wybór języka, i powie, co poleca. „Tylko kasa nr 1, reszty nie zmieniaj” zamyka sprawę i takiego pytania nie będzie.

Po Twojej zgodzie nikt nie odpowiada już na pytania, więc agent szuka ich wcześniej. Szkicuje plan na próbę, ogląda zapisane dane i dotychczasowych klientów i sprawdza, co masz lub rozstrzygasz tylko Ty: klucze, stare dane, dostęp, kwoty, kroki na produkcji. Pyta o to naraz, z przykładem i propozycją. Mniejsze sprawy trafiają do sekcji `Open choices` w SPEC.

Po pozytywnej recenzji agent pokazuje otwarte kwestie, najkosztowniejszą pomyłkę najpierw, a potem to, co dostaniesz, co się zmieni dla obecnych klientów i co musisz zrobić samodzielnie. Akceptacja wersji oznacza zgodę na jego propozycje. Możesz odpowiedzieć **Akceptuję** albo poprosić o zmianę. „Akceptuję, ale…” oznacza poprawioną wersję i ponowne pytanie. Gdy zapytasz „Co z ponowieniem zamówienia z rabatem 50%?”, agent odpowie i nadal będzie czekał na zgodę.

Przykładowo zlecenie nie rozstrzyga, czy podgląd dla 101 centów i 50% ma nadal zwracać 51 centów, czy odrzucić rabat. Propozycja do zatwierdzenia to HTTP 400, żeby podgląd odpowiadał warunkom nowego zakupu.

W przykładowej SPEC limit 40% dotyczy **nowych zamówień**. Dla nowego ID rabat 41–50% oznacza HTTP 400 bez zapisu. Dla istniejącego ID liczą się zapisana cena wyjściowa, rabat i należność. Jeśli zgadzają się z ponowieniem, odpowiedź to 200. Przykładowo po usunięciu awarii Billing ponowienie 101 centów z rabatem 50% uzupełni brakującą fakturę na 51 centów. Zmiana rabatu na 40% pod tym samym ID oznacza konflikt 409. Nowe zamówienie na 101 centów z rabatem 40% daje należność 61 centów.

### Plan i testy bez pytań

Zasięg zgody zapisuje linijka `Delivery` na końcu SPEC, w sekcji `After the yes`:

| Linijka | Co robi agent po „Akceptuję” |
| --- | --- |
| `Delivery: merge OWNER/REPO` | Domyślnie. Wszystko aż do scalenia, także przy ryzyku `high` |
| `Delivery: pull request OWNER/REPO` | Zostawia PR gotowy do scalenia. Powiedz „bez scalania” |
| `Delivery: local` | Niczego nie wysyła. Powiedz „tylko lokalnie” |
| Brak linijki | Pyta też o plan i o scalenie. Tak kończą się zadania zaczęte wcześniej |

Linijka jest częścią zatwierdzonego tekstu, więc jej zmiana wymaga nowej zgody. Plan zatwierdza niezależny recenzent. Sprawdza kolejność prac, właścicieli reguł, migrację i wycofanie oraz to, czy plan nie rozstrzyga po cichu czegoś, co należy do Ciebie.

W obu trybach agent [ustala oczekiwany wynik testu na podstawie zatwierdzonego kryterium](skills.md#wybór-procedury). W trybie `standard` sprawdza najpierw, czy test wskazuje oczekiwany błąd, potem wprowadza poprawkę i ponawia test. W trybie `high` [recenzja przypadków i weryfikacja kolejnych zadań](high-risk.md) odbywają się automatycznie po recenzji planu. W obu trybach agent osobno zleca recenzję wdrożenia, całej zmiany i treści PR.

### Kiedy agent się zatrzyma

1. Nie da się spełnić tego, co obiecuje specyfikacja, albo zostawia ona otwartą ważną sprawę: kwotę, dostęp, dane lub produkcję.
2. Brakuje czegoś, co masz tylko Ty, i bez tego nie da się skończyć ani sprawdzić reszty.
3. Trzeba by dotknąć produkcji albo usunąć dane.
4. Po limicie rund albo trzech nieudanych naprawach tego samego testu zostaje poważny błąd lub czerwony test.
5. Człowiek się sprzeciwia, w recenzji albo zwykłym komentarzu, np. „nie scalajcie jeszcze”, a poprawka w granicach specyfikacji tego nie załatwia. Zielone testy tu nie wystarczą.

Nie zadaje wtedy pytań po drodze. Kończy to, co bezpieczne, zostawia roboczy PR z powodem na górze opisu i raz pisze, co się stało i jakie są wyjścia. Niegotowy kod trafia na gałąź `blocked/<id>`. Zadanie `factory` jest na niej celowo czerwone. Dalej rusza dopiero po Twojej nowej zgodzie. Przenosi wtedy pracę z powrotem na `feature/<id>` i zamyka roboczy PR. Drobne sprawy rozstrzyga sam i wymienia w raporcie oraz w sekcji `Decided on the way` w PR.

### Od zgody do scalonego PR

Zgoda obejmuje wysłanie kodu z zapisami recenzji do wskazanego repozytorium, otwarcie PR, poprawki, odpowiedzi na uwagi, zgłoszenia `edge-case` dla uwag, które [rozjemca](reviewer.md#rozjemca-od-drugiego-odrzucenia) odłożył na później, i scalenie. Agent potrzebuje [dostępu do GitHub](publish.md).

| Co się dzieje | Co robi agent |
| --- | --- |
| Testy na GitHubie trwają | Czeka. W T3 Code zostanie obudzony, w innym kliencie czeka poleceniem `gh pr checks --watch` |
| Test wykrył usterkę | Naprawia przyczynę, powtarza recenzje i aktualizuje ten sam PR. Po trzech nieudanych próbach się zatrzymuje |
| Awaria sieci albo serwera testów | Ponawia test raz dla danego commitu |
| Zmienił się `main` | Dołącza zmiany i powtarza dowody i recenzje |
| Ktoś zostawił uwagę | Sprawdza ją w kodzie. Naprawia albo odpowiada z dowodem. Komentarz nie rozszerza zakresu |
| Człowiek się sprzeciwia | Naprawia, jeśli mieści się to w specyfikacji. W przeciwnym razie się zatrzymuje i nie scala |
| Testy się nie uruchomiły | Zgłasza to. Brak wyników nigdy nie oznacza powodzenia |

Na końcu dostajesz krótki raport: co działa, wyjątki od specyfikacji, co agent rozstrzygnął sam i co musisz zrobić. **Scalone nie znaczy wdrożone.** Zgoda wpisana w komentarzu na GitHubie się nie liczy.

## Co wykonuje agent

`pnpm factory` sprawdza stan lokalnego repozytorium. Rozmowę i delegowanie prowadzi główny agent według [procedury](../.agents/skills/factory/SKILL.md). Samo wywołanie CLI nie uruchamia modelu.

1. Dla nowego zadania `pnpm factory new historical-discounts high` wymaga czystego katalogu roboczego na commicie `main` lub `origin/main`, jeśli lokalny `main` nie istnieje. Pominięcie `high` wybiera tryb standardowy. Przy wznowieniu agent sprawdza gałąź i `pnpm factory status historical-discounts`.
2. Przed recenzją SPEC dla istniejącej trasy agent uruchamia `pnpm flow`, `pnpm flow POST /orders` i `pnpm factory context historical-discounts POST /orders orders place placeOrder billing`. W `CONTEXT.md` zapisuje kartę operacji, przepływ sprzed edycji, publiczne API i dostępne wskazówki z `impact`. Przy nieaktualnym indeksie Graphify sprawdza bieżący kod. Dla nowej trasy lub zmiany bez HTTP sam opisuje właściwe pliki, odpowiedzialność i nieweryfikowane założenia.
3. Po każdym kroku `pnpm factory run <id>` wskazuje kolejne działanie. Dla `author` agent uzupełnia dokument, test albo brakujący wynik. Dla `spawn` deleguje recenzję i przekazuje odpowiedź do `submit`. Dla `wait-for-user` przedstawia specyfikację. Gdy `kind` to `restart`, limit rund jest wyczerpany i agent się [zatrzymuje](#kiedy-agent-się-zatrzyma). Zapisuje zgodę przez `approve` dopiero po otrzymaniu jednoznacznej odpowiedzi na pytanie o konkretną wersję.
4. Przed recenzją BUILD agent dodaje do indeksu Git pliki wdrożenia i wykonuje `pnpm factory prove <id>`. Program uruchamia pełne `verify` i wiąże jego wynik z indeksem. W trybie `high` wcześniej muszą być gotowe wyniki wszystkich zadań. Gdy po recenzji PR pojawi się `ready`, agent dodaje również katalog funkcji do indeksu i wykonuje `pnpm factory check <id>`. Zgodę na commit i wysłanie daje linijka `Delivery`.

## Wznowienie i granice kontroli

Zmiana SPEC wymaga ponownej recenzji i nowej zgody. Zmiana PLAN zachowuje zgodę na niezmienioną SPEC. Gdy po zmianie sesji nie wiadomo, którą wersję pokazano, agent musi wyświetlić ją ponownie. Zmiana wdrożenia wymaga aktualnych wyników i ponowienia zależnych recenzji. Szczegóły dotyczące zmian testów opisuje [procedura high](high-risk.md).

### Gdy `main` zmieni się w trakcie pracy

Jeśli do `main` trafi inna zmiana, agent zabezpiecza lokalne zmiany, aktualizuje lokalny `main` i wprowadza go do `feature/<id>` przez `git rebase main` albo `git merge main`. Gdy PR jest już otwarty, używa wyłącznie `git merge main`. Po rozwiązaniu konfliktów kończy rebase albo zatwierdza scalenie i wykonuje `pnpm factory rebase <id>`. Hook pre-commit przepuszcza commit scalenia dokładnie `main` lub `origin/main` i podaje ten następny krok ([hooki](hooks.md)). To samo polecenie wskazują hook Stop przy zmianach w katalogu roboczym i hook przed edycją kodu. Polecenie zapisuje w `.features/<id>/base.json` najnowszy commit `main` lub `origin/main` zawarty w gałęzi. `config.json` i dziennik zostają bez zmian, więc funkcja zachowuje identyfikator i wcześniejsze oceny. Bez tego kroku polecenia `factory` na gałęzi z nowszym `main` kończą się komunikatem `Main moved into this branch…`, a CI zgłasza `Base changed…`. Pliki innych funkcji z `.features/` należą wtedy do bazy i nie są liczone jako dane tej funkcji. `base.json` może wskazywać wyłącznie commit z `main` zawarty w gałęzi.

| Etap | Po zmianie bazy |
| --- | --- |
| IDEA, REFINE, SPEC i decyzja o SPEC | Pozostają ważne. Oceniono treść dokumentów, a ta się nie zmieniła. Jeśli nowy `main` zmienia oczekiwany wynik, popraw SPEC jak przy każdej zmianie zakresu. |
| PLAN | Pozostaje ważny, chyba że `main` od początkowej bazy zmienił plik, który zmienia także ta funkcja. Wtedy pakiet planu zawiera pole `main` z listą wspólnych plików i ich zmianą w `main`. Potrzebna jest nowa recenzja planu. O zgodę agent pyta tylko w zadaniu bez linijki `Delivery`. Kontrola używa bieżącego indeksu, więc nakładający się plik dodany później również otwiera plan. |
| CASES (high) | `pnpm factory red <id>` mierzy RED od nowa na nowej bazie. Testy z `main` są częścią bazy. Nie trafiają do zmian testów ani do porażek RED tej funkcji. Potem nowa recenzja CASES i kontrole `slice` od T1. |
| BUILD, REVIEW, PR | Zawsze od nowa: `pnpm factory prove <id>` i trzy recenzje. Zmiany i dowód są liczone względem nowej bazy. |

Recenzja dotyczy treści, którą oceniono. Dokumenty projektowe nie zależą od bazy, a zmiany kodu i dowody są liczone względem niej. Plan wskazuje zmiany w konkretnych plikach, więc zmiana tych samych plików w `main` wymaga jego ponownej oceny. Sama nakładka plików nie dowodzi zmiany zachowania, a jej brak nie dowodzi zgodności. Rozbieżności w innych plikach mogą wykryć `prove` i recenzje kodu. Konflikt rozwiązany przez całkowite porzucenie zmiany funkcji w danym pliku nie otwiera planu. Niezgodność planu z kodem ocenia wtedy recenzja BUILD.

`ledger.json` zawiera oceny i zapis decyzji. CLI nie kopiuje treści Twojej wiadomości z akceptacją. W dokumentach, ocenach i różnicach między wersjami mogą znajdować się dane projektu. Przejrzyj je przed publikacją. [Hooki](hooks.md) rozpoznają wybrane narzędzia edycji. Zapis przez powłokę może je ominąć. Osoba kontrolująca pliki może sama skonstruować zapis zgody. Lokalna zgodność wyników nie potwierdza tożsamości rozmówcy, uruchomienia modelu ani kolejności każdej edycji.

Zadanie CI `factory` sprawdza kandydata narzędziami z gałęzi bazowej PR. Wymaga gałęzi `feature/<id>` i aktualnej podstawy, poza [zmianami tylko w dokumentacji](#zmiany-tylko-w-dokumentacji). Po zmianie `main` podstawę aktualizuje `pnpm factory rebase <id>`. Oddzielne zadanie [`verify`](../README.md#ochrona-zmian-na-githubie) uruchamia testy. Dołącz starter jako pierwszy commit na `main`. W istniejącym repozytorium zaplanuj wprowadzenie tej reguły i ochrony gałęzi. Dzienniki ze starszego formatu wymagają nowego przebiegu.

### Zmiany tylko w dokumentacji

PR z gałęzi spoza `feature/<id>` przechodzi zadanie `factory` bez funkcji, gdy od wspólnego przodka z bazą zmienia wyłącznie `README.md` w katalogu głównym albo pliki `docs/*.md` leżące bezpośrednio w `docs/`. Każdy taki plik musi być zwykłym plikiem bez prawa wykonywania. W nazwie przed rozszerzeniem dopuszczalne są litery ASCII, cyfry, `_`, `-` oraz kropki poza pierwszą pozycją. Listę ustala `isProseDoc` w [gates.mjs](../tools/delivery/gates.mjs) z gałęzi bazowej, więc PR nie może jej poszerzyć. Inna ścieżka po dowolnej stronie zmiany, także stara nazwa przy przeniesieniu i usunięty plik, wymaga zwykłej funkcji. Wyjątek nie obejmuje kodu i testów, kart scenariuszy w `docs/features/`, procedur w `docs/addy/`, `AGENTS.md`, `CLAUDE.md`, `CONSTRAINTS.md`, `ARCHITECTURE.md`, skilli, konfiguracji agentów i hooków, katalogów `tools/`, `.github/`, `db/` ani konfiguracji pakietów i narzędzi. Gałąź `feature/<id>` zawsze wymaga kompletnego `.features/<id>`. Lokalnie hook edycji nie traktuje tych plików jako produktu, a pre-commit poza `feature/<id>` sprawdza tylko lint TypeScript.

## Jak sprawdzić przebieg bez modelu

Po instalacji zależności `pnpm factory:demo` odtwarza [historyczny przykład dodania obsługi rabatów](../examples/order-discounts/REPORT.md) w tymczasowym repozytorium. Przechodzi osiem etapów z dziesięcioma symulowanymi recenzjami i dwiema symulowanymi zgodami. Uruchamia rzeczywiste testy na przykładzie. Zakres weryfikacji przykładu jest węższy od `pnpm verify` całego startera. Osobno `pnpm test:factory` sprawdza mechanizm obsługi decyzji, także odrzucanie spóźnionych odpowiedzi. Polecenia te nie publikują PR.

[Historyczny pilotaż z delegowaniem](pilot.md) dotyczy obniżenia limitu dla nowych zamówień z zachowaniem dawnych ponowień.
